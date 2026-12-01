// The 3D view of the board. Plain three.js behind a small class, so React only
// has to hand it a canvas and tell it when the board changes. This file is the
// only place three.js is imported, and it is loaded on demand.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Camera angles for each named view. az swings around the board, el is the
// height above the horizon, both in radians. flip shows the bottom.
const VIEWS = {
  free: { az: 0.66, el: 0.44, flip: false },
  deck: { az: 0, el: 1.555, flip: false },
  bottom: { az: 0, el: 1.555, flip: true },
  side: { az: 0, el: 0.035, flip: false },
  fins: { az: -0.9, el: 0.55, flip: true, tail: true },
};

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const direction = (az, el, out) => out.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));

export class BoardScene {
  constructor(canvas, { reducedMotion = false, onContextLost } = {}) {
    this.canvas = canvas;
    this.reducedMotion = reducedMotion;

    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    this.renderer = renderer;

    const scene = new Scene();
    // A soft studio to light the board and give the glass something to reflect.
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.035).texture;
    // Turned so the big overhead light sits behind the board. Straight overhead
    // it mirrors off the deck and bleaches the colour out of the top-down view.
    scene.environmentIntensity = 0.6;
    scene.environmentRotation.set(0.75, 0.3, 0);
    room.dispose();
    pmrem.dispose();
    this.scene = scene;

    this.camera = new PerspectiveCamera(26, 1, 1, 2000);
    // The key light travels with the viewer: from over the left shoulder,
    // aimed past the board, so whichever side faces you is lit.
    this.key = new DirectionalLight(0xffffff, 1.8);
    this.key.position.set(-0.7, 0.9, 0.2);
    this.key.target.position.set(0, 0, -1);
    this.camera.add(this.key, this.key.target);
    scene.add(this.camera);

    // pose turns the board over. frame maps board inches (x along, y across,
    // z up) onto three.js axes (x along, y up, z across).
    this.pose = new Group();
    this.frame = new Group();
    this.frame.rotation.x = -Math.PI / 2;
    this.pose.add(this.frame);
    scene.add(this.pose);

    this.boardMaterial = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 });
    this.finMaterial = new MeshPhysicalMaterial({ color: 0xf4f1ea, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 });
    this.board = new Mesh(new BufferGeometry(), this.boardMaterial);
    this.fins = new Mesh(new BufferGeometry(), this.finMaterial);
    this.frame.add(this.board, this.fins);

    // A soft shadow under the board, drawn from its own plan shape.
    this.shadowCanvas = document.createElement('canvas');
    this.shadowCanvas.width = 512;
    this.shadowCanvas.height = 256;
    this.shadowTexture = new CanvasTexture(this.shadowCanvas);
    this.shadow = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ map: this.shadowTexture, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.5 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    scene.add(this.shadow);

    // Scrolling the page should scroll the page, even over the board. This
    // listener is registered before the controls so it runs first; a pinch
    // (which browsers report as ctrl + wheel) still zooms.
    this.onWheel = (e) => {
      if (!e.ctrlKey) e.stopImmediatePropagation();
    };
    canvas.addEventListener('wheel', this.onWheel, { passive: true });

    const controls = new OrbitControls(this.camera, canvas);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.75;
    // A slow turn while nobody is touching it. It stops at the first touch,
    // or after a while, so an open tab is not left drawing frames.
    controls.autoRotate = !reducedMotion;
    controls.autoRotateSpeed = 0.7;
    this.spinUntil = performance.now() + 25000;
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
      this.anim = null;
      this.touched = true;
    });
    this.controls = controls;

    this.onLost = (e) => {
      e.preventDefault();
      onContextLost?.();
    };
    canvas.addEventListener('webglcontextlost', this.onLost);

    this.view = 'free';
    this.flip = 0;
    this.zoom = 1;
    this.touched = false; // has the viewer moved the camera themselves
    this.textures = new Map(); // artwork canvas -> its texture
    this.artwork = null;
    this.fitD = 0; // camera distance that frames the board in the current view
    this.size = { L: 72, W: 19, up: 3, down: 3 };
    this.dirty = true;
    this.anim = null;
    this.running = false;
    this.tmp = new Vector3();
    this.target = new Vector3();
    this.tick = this.tick.bind(this);
  }

  // ─── CONTENT ──────────────────────────────────────────────────────────────

  /** board and fins are the meshes from geometry.js and fins.js; outline is outlineHalf(). */
  setBoard(board, fins, outline) {
    const fill = (mesh, data) => {
      const g = mesh.geometry;
      const same = g.getAttribute('position')?.count === data.positions.length / 3 && g.index?.count === data.indices.length;
      if (same) {
        g.getAttribute('position').array.set(data.positions);
        g.getAttribute('position').needsUpdate = true;
        g.getAttribute('normal').array.set(data.normals);
        g.getAttribute('normal').needsUpdate = true;
        if (data.uvs) {
          g.getAttribute('uv').array.set(data.uvs);
          g.getAttribute('uv').needsUpdate = true;
        }
      } else {
        g.dispose();
        const next = new BufferGeometry();
        next.setAttribute('position', new BufferAttribute(data.positions.slice(), 3));
        next.setAttribute('normal', new BufferAttribute(data.normals.slice(), 3));
        if (data.uvs) next.setAttribute('uv', new BufferAttribute(data.uvs.slice(), 2));
        next.setIndex(new BufferAttribute(data.indices, 1));
        mesh.geometry = next;
      }
      mesh.geometry.computeBoundingSphere();
    };
    fill(this.board, board);
    fill(this.fins, fins);
    this.fins.visible = fins.indices.length > 0;

    // Sit the board on the origin, centred on its length and its height.
    const f = board.fns;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 2; i < board.positions.length; i += 3) {
      minZ = Math.min(minZ, board.positions[i]);
      maxZ = Math.max(maxZ, board.positions[i]);
    }
    let finZ = minZ;
    for (let i = 2; i < fins.positions.length; i += 3) finZ = Math.min(finZ, fins.positions[i]);
    const mid = (minZ + maxZ) / 2;
    this.frame.position.set(-f.L / 2, -mid, 0);
    const lengthChanged = Math.abs(this.size.L - f.L) > 0.01 || Math.abs(this.size.W - f.W) > 0.01;
    this.size = { L: f.L, W: f.W, up: maxZ - mid, down: mid - finZ };

    this.drawShadow(outline, f);
    this.shadow.scale.set(f.L * 1.3, f.W * 2.2, 1);
    this.shadow.position.set(0, -(mid - minZ) - 0.085 * f.L, 0);

    if (!this.fitD) this.applyView(false);
    else if (lengthChanged && !this.anim) this.refit();
    this.dirty = true;
  }

  drawShadow(outline, f) {
    const c = this.shadowCanvas;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    const sx = c.width / (f.L * 1.3);
    const sy = c.height / (f.W * 2.2);
    const ox = (c.width - f.L * sx) / 2;
    const oy = c.height / 2;
    // Draw the shape far off to the side and keep only the blurred shadow it casts.
    const off = 4000;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetX = off;
    ctx.beginPath();
    outline.forEach(([x, y], i) => {
      const px = ox + x * sx - off;
      const py = oy - y * sy * 0.92;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    for (let i = outline.length - 1; i >= 0; i--) ctx.lineTo(ox + outline[i][0] * sx - off, oy + outline[i][1] * sy * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    this.shadowTexture.needsUpdate = true;
  }

  /**
   * The painted artwork canvas. Call again whenever it has been repainted.
   * The viewer paints two canvases, a light one while a control is moving and
   * a sharp one when it stops, so each keeps its own texture here.
   */
  setArtwork(canvas) {
    let texture = this.textures.get(canvas);
    if (!texture) {
      texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      this.textures.set(canvas, texture);
    }
    if (this.artwork !== texture) {
      const first = !this.artwork;
      this.artwork = texture;
      this.boardMaterial.map = texture;
      if (first) this.boardMaterial.needsUpdate = true;
    }
    texture.needsUpdate = true;
    this.dirty = true;
  }

  setFinish(finish) {
    const sanded = finish === 'sanded';
    this.boardMaterial.clearcoat = sanded ? 0.12 : 1;
    this.boardMaterial.clearcoatRoughness = sanded ? 0.5 : 0.08;
    this.boardMaterial.roughness = sanded ? 0.66 : 0.34;
    this.dirty = true;
  }

  setFinColor(hex) {
    this.finMaterial.color.set(hex);
    this.dirty = true;
  }

  // ─── CAMERA ───────────────────────────────────────────────────────────────

  // The corners the camera has to keep in frame for a view.
  corners(view) {
    const { L, W, up, down } = this.size;
    const h = Math.max(up, down);
    const x0 = view.tail ? -L / 2 - 1 : -L / 2;
    const x1 = view.tail ? -L / 2 + Math.min(30, L * 0.42) : L / 2;
    const pts = [];
    for (const x of [x0, x1]) for (const y of [-h, h]) for (const z of [-W / 2, W / 2]) pts.push([x, y, z]);
    return { pts, centre: [(x0 + x1) / 2, 0, 0] };
  }

  // How far back the camera must sit, looking along dir, to frame those corners.
  fit(view) {
    const cam = this.camera;
    const { pts, centre } = this.corners(view);
    const dir = direction(view.az, view.el, new Vector3());
    const target = new Vector3(...centre);
    const keep = { pos: cam.position.clone(), quat: cam.quaternion.clone() };
    let d = this.size.L * 2.5;
    const fill = 0.93;
    for (let i = 0; i < 7; i++) {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld(true);
      let m = 0.0001;
      for (const p of pts) {
        this.tmp.set(p[0], p[1], p[2]).project(cam);
        m = Math.max(m, Math.abs(this.tmp.x), Math.abs(this.tmp.y));
      }
      d *= m / fill;
    }
    cam.position.copy(keep.pos);
    cam.quaternion.copy(keep.quat);
    cam.updateMatrixWorld(true);
    return { d, target };
  }

  place(az, el, d, target, flip) {
    direction(az, el, this.tmp);
    this.camera.position.copy(target).addScaledVector(this.tmp, d);
    this.controls.target.copy(target);
    this.camera.lookAt(target);
    this.pose.rotation.x = flip * Math.PI;
    this.flip = flip;
    this.target.copy(target);
  }

  /** Move to a named view. */
  setView(name, animate = true) {
    if (!VIEWS[name]) return;
    this.view = name;
    this.zoom = 1;
    this.touched = false;
    this.controls.autoRotate = false;
    this.applyView(animate && !this.reducedMotion);
  }

  // The board or the canvas changed size. Keep looking from the same angle,
  // just step back or forward so the board still fills the frame.
  refit() {
    const v = this.fit(VIEWS[this.view]);
    const rel = this.camera.position.clone().sub(this.controls.target);
    const scale = this.fitD ? v.d / this.fitD : 1;
    this.controls.target.copy(v.target);
    this.camera.position.copy(v.target).add(rel.multiplyScalar(scale));
    this.fitD = v.d;
    this.controls.minDistance = v.d * 0.3;
    this.controls.maxDistance = v.d * 1.9;
    this.dirty = true;
  }

  applyView(animate) {
    const view = VIEWS[this.view];
    const { d, target } = this.fit(view);
    const dist = d * this.zoom;
    this.fitD = d;
    this.controls.minDistance = d * 0.3;
    this.controls.maxDistance = d * 1.9;
    const to = { az: view.az, el: view.el, d: dist, target, flip: view.flip ? 1 : 0 };
    if (!animate) {
      this.anim = null;
      this.place(to.az, to.el, to.d, to.target, to.flip);
      this.controls.update();
      this.dirty = true;
      return;
    }
    // Start from wherever the camera is now.
    const rel = this.camera.position.clone().sub(this.controls.target);
    const fromD = rel.length() || dist;
    let fromAz = Math.atan2(rel.x, rel.z);
    const fromEl = Math.asin(Math.max(-1, Math.min(1, rel.y / fromD)));
    // Take the short way round.
    while (fromAz - to.az > Math.PI) fromAz -= 2 * Math.PI;
    while (fromAz - to.az < -Math.PI) fromAz += 2 * Math.PI;
    this.anim = { t0: performance.now(), ms: 750, from: { az: fromAz, el: fromEl, d: fromD, target: this.controls.target.clone(), flip: this.flip }, to };
    this.dirty = true;
  }

  zoomBy(factor) {
    const v = this.fit(VIEWS[this.view]);
    const rel = this.camera.position.clone().sub(this.controls.target);
    const d = Math.min(v.d * 1.9, Math.max(v.d * 0.3, rel.length() * factor));
    this.camera.position.copy(this.controls.target).add(rel.setLength(d));
    this.zoom = d / v.d;
    this.dirty = true;
  }

  resize(width, height) {
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.fitD && !this.anim) this.refit();
    this.dirty = true;
  }

  // ─── LOOP ─────────────────────────────────────────────────────────────────

  start() {
    if (this.running) return;
    this.running = true;
    this.renderer.setAnimationLoop(this.tick);
  }

  stop() {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }

  tick(now) {
    let moving = false;
    if (this.anim) {
      const { t0, ms, from, to } = this.anim;
      const k = Math.min(1, (now - t0) / ms);
      const e = ease(k);
      const target = this.tmpTarget || (this.tmpTarget = new Vector3());
      target.lerpVectors(from.target, to.target, e);
      this.place(from.az + (to.az - from.az) * e, from.el + (to.el - from.el) * e, from.d + (to.d - from.d) * e, target, from.flip + (to.flip - from.flip) * e);
      if (k >= 1) this.anim = null;
      moving = true;
    } else {
      if (this.controls.autoRotate && now > this.spinUntil) this.controls.autoRotate = false;
      moving = this.controls.update();
    }
    if (moving || this.dirty) {
      this.dirty = false;
      this.renderer.render(this.scene, this.camera);
      // Tell the page once there is a painted board to look at, not before.
      if (!this.painted && this.artwork && this.fitD) {
        this.painted = true;
        this.onFirstFrame?.();
      }
    }
  }

  /**
   * The board from a named angle as a JPEG data URL of exactly width x height, on white, for the spec sheet.
   * closer < 1 moves the camera in: the fit allows for the board's whole bounding box, and from an angle the
   * board itself leaves the corners of that box empty. The view on screen is put back as it was afterwards.
   */
  capture(viewName, width, height, closer = 1) {
    const view = VIEWS[viewName];
    const ratio = this.renderer.getPixelRatio();
    const keep = {
      w: this.canvas.width / ratio,
      h: this.canvas.height / ratio,
      aspect: this.camera.aspect,
      position: this.camera.position.clone(),
      quaternion: this.camera.quaternion.clone(),
      target: this.controls.target.clone(),
      flip: this.flip,
    };
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const { d, target } = this.fit(view);
    this.place(view.az, view.el, d * closer, target, view.flip ? 1 : 0);
    this.camera.updateMatrixWorld(true);
    this.renderer.render(this.scene, this.camera);

    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(this.canvas, 0, 0, width, height);

    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(keep.w, keep.h, false);
    this.camera.aspect = keep.aspect;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(keep.position);
    this.camera.quaternion.copy(keep.quaternion);
    this.controls.target.copy(keep.target);
    this.pose.rotation.x = keep.flip * Math.PI;
    this.flip = keep.flip;
    this.dirty = true;
    return out.toDataURL('image/jpeg', 0.86);
  }

  /** The current view as a PNG data URL, on the page's dark backdrop. */
  snapshot(caption) {
    this.renderer.render(this.scene, this.camera);
    const src = this.canvas;
    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext('2d');
    const g = ctx.createRadialGradient(out.width / 2, out.height * 0.42, 0, out.width / 2, out.height * 0.42, out.width * 0.75);
    g.addColorStop(0, '#3a3430');
    g.addColorStop(1, '#1c1917');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(src, 0, 0);
    if (caption) {
      const px = Math.round(out.width / 46);
      ctx.font = `600 ${px}px Cabin, Arial, sans-serif`;
      ctx.fillStyle = 'rgba(245, 240, 225, 0.85)';
      ctx.textBaseline = 'bottom';
      ctx.fillText(caption, px * 1.4, out.height - px * 1.2);
    }
    return out.toDataURL('image/png');
  }

  dispose() {
    this.stop();
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.controls.dispose();
    this.board.geometry.dispose();
    this.fins.geometry.dispose();
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
    this.shadowTexture.dispose();
    for (const texture of this.textures.values()) texture.dispose();
    this.boardMaterial.dispose();
    this.finMaterial.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
