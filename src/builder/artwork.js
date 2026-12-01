// Paints the board's graphics onto one canvas, which the 3D scene wraps around
// the board. The deck is the top half of the canvas, the bottom is the lower
// half. Everything is drawn in board inches, the way it would be taped out in
// the glassing bay: x from the tail to the nose, y up from the stringer as you
// look at that side of the board.
import { TEX_PAD, boardFunctions, outlineHalf } from './geometry.js';
import { finLayout, finBase } from './fins.js';
import { makeNoise } from './noise.js';
import { dims, litres } from './format.js';
import { FOAM } from './design.js';

const STRINGER = 'rgba(140, 102, 62, 0.6)';
const PENCIL = 'rgba(58, 54, 50, 0.82)';
const LAP = 1.15; // how far a tinted lamination wraps onto the other side

const lerp = (a, b, t) => a + (b - a) * t;
const real = (c) => (c && c !== 'clear' ? c : null);
const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

// ─── SWIRLS ─────────────────────────────────────────────────────────────────

const swirls = new Map();

// A resin swirl: bands of colour pulled along the board and folded back on
// themselves. Drawn small and scaled up, which also softens the edges the way
// resin bleeds.
function swirlCanvas(colors, seed, w, h) {
  // Worked out over a board-sized patch, 80" by 22", then stretched to fit.
  // Tying it to the real size would pour a new swirl at every step of a slider.
  const lengthIn = 80;
  const widthIn = 22;
  const id = `${colors.join()}|${seed}|${w}|${h}`;
  if (swirls.has(id)) return swirls.get(id);
  const { fbm } = makeNoise(seed);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const cols = colors.map((c) => rgb(real(c) || FOAM));
  const n = cols.length;
  for (let py = 0; py < h; py++) {
    const y = ((py / h - 0.5) * widthIn) / 6.6;
    for (let px = 0; px < w; px++) {
      const x = ((px / w) * lengthIn) / 17;
      const qx = fbm(x + 1.7, y + 9.2);
      const qy = fbm(x + 8.3, y + 2.8);
      const rx = fbm(x + 2.4 * qx + 1.2, y + 2.4 * qy + 5.1);
      const ry = fbm(x + 2.4 * qx + 6.7, y + 2.4 * qy + 3.9);
      const v = fbm(x + 2.1 * rx, y + 2.1 * ry) * 1.45 + qx * 0.55 + 8;
      const band = (v - Math.floor(v)) * n;
      const i0 = Math.floor(band) % n;
      const fr = band - Math.floor(band);
      // Hold each colour, then blend into the next over the last part of its band.
      const k = fr < 0.8 ? 0 : (fr - 0.8) / 0.2;
      const t = k * k * (3 - 2 * k);
      const a = cols[i0];
      const b = cols[(i0 + 1) % n];
      const o = (py * w + px) * 4;
      img.data[o] = a[0] + (b[0] - a[0]) * t;
      img.data[o + 1] = a[1] + (b[1] - a[1]) * t;
      img.data[o + 2] = a[2] + (b[2] - a[2]) * t;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  if (swirls.size > 6) swirls.delete(swirls.keys().next().value);
  swirls.set(id, canvas);
  return canvas;
}

// ─── LOGO ───────────────────────────────────────────────────────────────────

const inks = new Map();

// The logo file is black line art on white. Turn the darkness of each pixel
// into opacity, so it can be laid on any colour in any ink.
function inked(img, color) {
  if (inks.has(color)) return inks.get(color);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const [r, g, b] = rgb(color);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    d[i + 3] = ((255 - lum) * d[i + 3]) / 255;
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  ctx.putImageData(data, 0, 0);
  if (inks.size > 4) inks.delete(inks.keys().next().value);
  inks.set(color, canvas);
  return canvas;
}

// ─── PAINTING ───────────────────────────────────────────────────────────────

let layer; // scratch canvas for the colour work, reused between paints

/** Draw in a small upright frame at (x, y), turned by rot. Inside, y points down so text reads normally. */
function local(ctx, x, y, rot, draw) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, -1);
  draw();
  ctx.restore();
}

function slot(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fill();
}

function text(ctx, str, x, y, size, font, color, { align = 'left', spacing = 0 } = {}) {
  local(ctx, x, y, 0, () => {
    ctx.scale(size / 100, size / 100);
    ctx.font = font.replace('SIZE', '100px');
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(str, 0, 0);
  });
}

/**
 * Paint both sides of the board.
 *   spec    { model, tail, fins, length, width, thickness }
 *   design  the look: see defaultDesign() in share.js
 *   volume  litres, written on the stringer
 *   logo    the PJD logo image once it has loaded, or null
 *   art     the customer's own artwork, or null
 *   quality 1 for full detail, lower on small devices
 */
export function paintBoard(canvas, { spec, design, volume, logo, art, quality = 1 }) {
  const ctx = canvas.getContext('2d');
  const CW = canvas.width;
  const CH = canvas.height;
  const f = boardFunctions(spec);
  const L = f.L;
  const S = f.hwMax * TEX_PAD;
  const half = outlineHalf(spec, 150);
  const fins = finLayout(spec, f);
  const notch = f.edgeX(0);

  if (!layer || layer.width !== CW || layer.height !== CH) {
    layer = document.createElement('canvas');
    layer.width = CW;
    layer.height = CH;
  }
  const lctx = layer.getContext('2d');

  const tracePlan = (c) => {
    c.beginPath();
    half.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    for (let i = half.length - 1; i >= 0; i--) c.lineTo(half[i][0], -half[i][1]);
    c.closePath();
  };
  const band = (c, width, color) => {
    c.lineJoin = 'round';
    c.lineWidth = width;
    c.strokeStyle = color;
    tracePlan(c);
    c.stroke();
  };
  const erase = (c, draw) => {
    c.save();
    c.globalCompositeOperation = 'destination-out';
    draw();
    c.restore();
  };
  const fillAll = (c, style) => {
    c.fillStyle = style;
    c.fillRect(-1, -S - 1, L + 2, 2 * S + 2);
  };

  // The colour work for one look, drawn in solid colour onto the scratch layer.
  // Returns how far in from the rail the look's own edge sits, for the pinline.
  const paintLook = (c, look) => {
    const [c1, c2, c3] = look.colors.map(real);
    const amount = look.amount ?? 0.5;
    switch (look.layout) {
      case 'tint':
        if (c1) fillAll(c, c1);
        return 1.4;
      case 'rails': {
        const w = lerp(1.1, 3.4, amount);
        if (c2) fillAll(c, c2);
        if (c1) band(c, 2 * w, c1);
        return w;
      }
      case 'bands': {
        const margin = 0.85;
        const w = lerp(1, 2.5, amount);
        if (c2) band(c, 2 * (margin + 2 * w), c2);
        else erase(c, () => band(c, 2 * (margin + 2 * w), '#000'));
        if (c1) band(c, 2 * (margin + w), c1);
        else erase(c, () => band(c, 2 * (margin + w), '#000'));
        erase(c, () => band(c, 2 * margin, '#000'));
        return margin + 2 * w;
      }
      case 'fade': {
        const g = c.createLinearGradient(0, 0, L, 0);
        const a = c1 || c2;
        const b = c2 || c1;
        if (!a) return 1.4;
        const fadeOut = (hex) => `rgba(${rgb(hex).join(',')},0)`;
        g.addColorStop(0.08, c1 || fadeOut(b));
        g.addColorStop(0.92, c2 || fadeOut(a));
        fillAll(c, g);
        return 1.4;
      }
      case 'dip': {
        const reach = lerp(0.14, 0.62, amount) * L;
        const slant = S * 0.28;
        const nose = look.end !== 'tail';
        const edge = nose ? L - reach : reach;
        const far = nose ? L + 2 : -2;
        const shape = (inset) => {
          c.beginPath();
          c.moveTo(far, -S - 1);
          c.lineTo(edge + inset - slant, -S - 1);
          c.lineTo(edge + inset + slant, S + 1);
          c.lineTo(far, S + 1);
          c.closePath();
          c.fill();
        };
        const dir = nose ? -1 : 1;
        if (c2) { c.fillStyle = c2; shape(dir * 0.75); }
        if (c1) { c.fillStyle = c1; shape(0); } else erase(c, () => shape(0));
        return 1.4;
      }
      case 'stripes': {
        const w = lerp(1.2, 5.5, amount);
        const pin = 0.42;
        const gap = 0.5;
        if (c2) {
          c.fillStyle = c2;
          c.fillRect(-1, w / 2 + gap, L + 2, pin);
          c.fillRect(-1, -w / 2 - gap - pin, L + 2, pin);
        }
        if (c1) { c.fillStyle = c1; c.fillRect(-1, -w / 2, L + 2, w); }
        return 1.4;
      }
      case 'swirl': {
        const cols = [c1, c2, c3].map((x) => x || 'clear');
        const sw = Math.round(900 * quality);
        const img = swirlCanvas(cols, look.seed || 1, sw, Math.round(sw / 4));
        c.imageSmoothingQuality = 'high';
        c.drawImage(img, 0, -S, L, 2 * S);
        return 1.4;
      }
      default:
        return 1.4;
    }
  };

  const faces = [
    { id: 'deck', mid: CH / 4, look: design.deck },
    { id: 'bottom', mid: (3 * CH) / 4, look: design.bottom.same ? design.deck : design.bottom },
  ];

  for (const face of faces) {
    const top = face.mid - CH / 4;
    const setFrame = (c) => c.setTransform(CW / L, 0, 0, -(CH / 4) / S, 0, face.mid);
    // Lay the scratch layer over the board the way tinted resin sits on foam:
    // colours darken what is under them, so the stringer still shows through.
    const lay = (alpha = 1) => {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = alpha;
      ctx.drawImage(layer, 0, top, CW, CH / 2, 0, top, CW, CH / 2);
      ctx.restore();
    };
    const freshLayer = () => {
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, top, CW, CH / 2);
      setFrame(lctx);
    };

    ctx.save();
    lctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(0, top, CW, CH / 2);
    ctx.clip();
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.beginPath();
    lctx.rect(0, top, CW, CH / 2);
    lctx.clip();

    // Foam and stringer.
    setFrame(ctx);
    fillAll(ctx, FOAM);
    ctx.fillStyle = STRINGER;
    ctx.fillRect(notch, -0.065, L - notch, 0.13);

    // This side's own colour work.
    freshLayer();
    const inset = paintLook(lctx, face.look);
    lay();

    // What the other side's lamination or rail spray brings around the rail.
    if (face.id === 'bottom') {
      const deck = design.deck;
      const wrap = { tint: LAP, swirl: LAP, fade: LAP, rails: Math.min(lerp(1.1, 3.4, deck.amount ?? 0.5), 1.6) }[deck.layout];
      const sameRails = design.bottom.same && deck.layout === 'rails';
      if (wrap && !sameRails) {
        freshLayer();
        lctx.save();
        lctx.scale(1, -1); // same board, seen from the other side
        paintLook(lctx, deck);
        lctx.restore();
        lctx.save();
        lctx.globalCompositeOperation = 'destination-in';
        band(lctx, 2 * wrap, '#000');
        lctx.restore();
        lay(design.bottom.same ? 0.45 : 1);
      }
    }

    // Pinline, drawn in solid colour on top.
    if (design.pinline?.on) {
      freshLayer();
      const at = Math.max(inset, 0.6);
      band(lctx, 2 * (at + 0.07), design.pinline.color);
      erase(lctx, () => band(lctx, 2 * (at - 0.07), '#000'));
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(layer, 0, top, CW, CH / 2, 0, top, CW, CH / 2);
      ctx.restore();
    }

    setFrame(ctx);

    // The customer's own artwork.
    if (art?.image && art.side === face.id) {
      const w = art.size * f.W;
      const h = (w * art.image.height) / art.image.width;
      const y = art.y * f.halfWidth(art.x * L);
      ctx.save();
      if (art.blend) ctx.globalCompositeOperation = 'multiply';
      local(ctx, art.x * L, y, (art.rot * Math.PI) / 180, () => ctx.drawImage(art.image, -w / 2, -h / 2, w, h));
      ctx.restore();
    }

    // Logo, with the wording Paul's boards carry under it.
    const place = face.id === 'deck' ? design.logo.deck : design.logo.bottom;
    if (logo && place && place !== 'none') {
      const big = place === 'large';
      const x = { nose: L - Math.max(0.2 * L, 12.5), mid: 0.52 * L, tail: 0.25 * L, large: 0.57 * L }[place];
      const len = big ? Math.min(Math.max(0.62 * f.W, 9), 14) : Math.min(Math.max(0.36 * f.W, 5.5), 8.5);
      const hgt = (len * logo.height) / logo.width;
      const t = len * 0.062; // height of the lettering under the mark
      const block = hgt + 2.7 * t;
      // The small logo sits between the stringer and the rail. The big one
      // straddles the stringer.
      const room = f.halfWidth(x);
      const mid = big ? 0 : Math.min(0.5 * room, room - block / 2 - 0.9);
      const y = mid + block / 2 - hgt / 2;
      const mark = inked(logo, design.logo.ink);
      local(ctx, x, y, 0, () => ctx.drawImage(mark, -len / 2, -hgt / 2, len, hgt));
      const base = y - hgt / 2;
      text(ctx, 'PAUL JEGGELS DESIGNS', x, base - t * 1.3, t, 'italic 700 SIZE Cabin, Arial, sans-serif', design.logo.ink, { align: 'center', spacing: 6 });
      text(ctx, 'JEFFREYS BAY', x, base - t * 2.35, t * 0.62, 'italic 600 SIZE Cabin, Arial, sans-serif', design.logo.ink, { align: 'center', spacing: 14 });
    }

    if (face.id === 'deck') {
      // Leash plug.
      const px = Math.max(2.7, notch + 2.4);
      ctx.fillStyle = '#211f1d';
      ctx.beginPath(); ctx.arc(px, 0, 0.58, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3b3835';
      ctx.beginPath(); ctx.arc(px, 0, 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9a948b';
      ctx.fillRect(px - 0.06, -0.42, 0.12, 0.84);
      // The name Paul would pencil on the stringer.
      if (design.name) {
        text(ctx, design.name, Math.max(0.15 * L, px + 3), 0.42, 1.05, '600 SIZE Caveat, "Bradley Hand", cursive', PENCIL);
      }
    } else {
      // Fin boxes. Board y is mirrored on this side.
      if (design.finSystem !== 'glass') {
        for (const fin of fins) {
          const single = fin.shape === 'single';
          const base = finBase(fin);
          const len = single ? (fin.scale > 0.8 ? 10.5 : 8.5) : base + 0.5;
          const wid = single ? 0.78 : 0.44;
          const ux = Math.cos(fin.toe);
          const uy = -fin.side * Math.sin(fin.toe);
          const cx = fin.x + ux * (base / 2);
          const cy = -(fin.y + uy * (base / 2));
          local(ctx, cx, cy, Math.atan2(-uy, ux), () => {
            ctx.fillStyle = '#1f1d1b';
            slot(ctx, -len / 2, -wid / 2, len, wid, wid * 0.3);
            ctx.fillStyle = fin.ghost ? '#5d5852' : '#34312e';
            slot(ctx, -len / 2 + 0.12, -wid / 4, len - 0.24, wid / 2, wid * 0.15);
          });
        }
      }
      // Dimensions on the stringer, the way a shaper signs a board.
      const note = `${dims(spec)}   ${litres(volume)} L`;
      text(ctx, note, Math.max(0.27 * L, 19), 0.4, 0.78, '600 SIZE Caveat, "Bradley Hand", cursive', PENCIL);
    }

    ctx.restore();
    lctx.restore();
  }
}

/** Colour at the rail of a look, for things that should match it. */
export function railColor(look) {
  const [c1] = look.colors;
  return look.layout === 'tint' || look.layout === 'rails' ? real(c1) : null;
}
