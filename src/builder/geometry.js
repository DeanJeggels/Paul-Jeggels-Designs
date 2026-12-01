// Parametric surfboard geometry. Pure functions with no DOM and no three.js,
// so the same code runs in the browser, in the prerender and in node tests.
//
// Units are inches. Board frame: x runs from the tail (0) to the nose (L),
// y runs across the board with 0 on the stringer, z points up through the deck.
// z = 0 is the lowest point of the bottom along the stringer.
//
// A board is built from five curves, the same ones a shaper works with:
//   outline    half width along the length (two Bezier curves that meet at the
//              wide point, plus the cut of the tail)
//   rocker     height of the bottom along the stringer
//   foil       thickness along the stringer
//   rail       how the deck rolls down to the rail and how hard the bottom edge is
//   bottom     concave, vee and belly
import { MODELS, tailFor } from './models.js';

const IN3_TO_LITRES = 0.016387064;
const LUT = 180; // samples per outline curve
export const TEX_PAD = 1.06; // texture half-span as a multiple of the half width

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
const rad = (deg) => (deg * Math.PI) / 180;
const bez = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
};
// Rises from 0 at a to 1 at m, falls back to 0 at b.
const bump = (x, a, m, b) => (x < m ? smooth((x - a) / (m - a)) : smooth((b - x) / (b - m)));
// |x| with the point rounded off, scaled so sabs(1) = 1.
const SABS_E = 0.07;
const SABS_N = Math.sqrt(1 + SABS_E * SABS_E) - SABS_E;
const sabs = (x) => (Math.sqrt(x * x + SABS_E * SABS_E) - SABS_E) / SABS_N;
// Value along the board from three stops: tail, middle, nose.
const along = (xi, s) =>
  xi < 0.5 ? lerp(s[0], s[1], smooth(xi / 0.5)) : lerp(s[1], s[2], smooth((xi - 0.5) / 0.5));

// ─── OUTLINE ────────────────────────────────────────────────────────────────

// One side of the outline: a cubic Bezier from the wide point (wx, wy) to an
// end point (ex, ey) that it reaches travelling along (dx, dy). The handle at
// the end is fixed at length b. The handle at the wide point is solved so the
// curve passes through the target (tx, ty), which is how the template is held
// to a real measurement: the width 12" from the nose or tail.
function solveSegment({ wx, wy, ex, ey, dx, dy, b, tx, ty }) {
  const dir = Math.sign(ex - wx);
  // Keep the end handle inside the board.
  const bMax = dy > 1e-6 ? ((wy - ey) * 0.98) / dy : Infinity;
  const bb = Math.min(b, bMax);
  const p2x = ex + bb * dx;
  const p2y = ey + bb * dy;
  // Two limits on the wide point handle. Past the first the curve would double
  // back on itself. Past the second it would stop being fair: the outline
  // would bulge and then flatten into the end, the way a pinched tail does.
  // The second limit is where the handle meets the line the end leaves along.
  const fair = dy > 1e-6 ? Math.abs(ex + ((wy - ey) * dx) / dy - wx) : Infinity;
  const aMax = Math.min(Math.abs(p2x - wx) * 0.995, fair * 0.985);

  const yAt = (a, x) => {
    const p1x = wx + dir * a;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const bx = bez(wx, p1x, p2x, ex, mid);
      if ((bx - x) * dir < 0) lo = mid;
      else hi = mid;
    }
    return bez(wy, wy, p2y, ey, (lo + hi) / 2);
  };

  let lo = 0;
  let hi = aMax;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (yAt(mid, tx) < ty) lo = mid;
    else hi = mid;
  }
  const a = (lo + hi) / 2;
  return {
    x: [wx, wx + dir * a, p2x, ex],
    y: [wy, wy, p2y, ey],
    a,
    aMax,
    reached: yAt(a, tx),
  };
}

// The cut of the tail: how far forward of the tail tip the edge sits at a
// distance y from the stringer. Zero everywhere for tails that close to a point.
function makeEdge(tail, wc, hwMax, phi) {
  if (tail.edge === 'squash') {
    const e0 = tail.bulge * hwMax;
    const r = Math.min(tail.radius * hwMax, wc * 0.9);
    const yc = wc - r * Math.cos(phi);
    const at = (y) => {
      const base = e0 * (y / wc) * (y / wc);
      if (y <= yc) return base;
      const d = y - yc;
      return base + r - Math.sqrt(Math.max(0, r * r - d * d));
    };
    return { at, cornerX: at(wc) };
  }
  if (tail.edge === 'diamond') {
    const d = tail.point * hwMax;
    return { at: (y) => d * sabs(y / wc), cornerX: d };
  }
  if (tail.edge === 'swallow') {
    // A straight V with the point of the notch rounded off.
    const depth = tail.depth * hwMax;
    return { at: (y) => depth * (1 - sabs(clamp(y / wc, 0, 1))), cornerX: 0 };
  }
  return { at: () => 0, cornerX: 0 };
}

function buildTemplate(model, tailId) {
  const L = model.ref.length;
  const hwMax = model.ref.width / 2;
  const o = model.outline;
  const tail = tailFor(model, tailId);
  const baseTail = tailFor(model, model.defaultTail);
  const xw = L / 2 + o.widePoint;

  const wc = (tail.block || 0) * hwMax;
  const tailY = wc > 0 ? wc : (tail.tip || 0) * hwMax;
  const t12 = (o.t12 * (tail.t12k / baseTail.t12k)) / 2;
  // Round tails leave the stringer square on. The others turn in at an angle
  // set from this board's own tail width, so a wide fish and a narrow gun
  // both get a fair curve.
  const phi = tail.angle ? rad(tail.angle) : Math.atan((tail.flare * (t12 - tailY)) / 12);
  const edge = makeEdge(tail, wc, hwMax, phi);
  const rear = solveSegment({
    wx: xw, wy: hwMax,
    ex: edge.cornerX, ey: tailY,
    dx: Math.cos(phi), dy: Math.sin(phi),
    b: tail.kb * hwMax,
    tx: 12, ty: t12,
  });

  const th = rad(o.nose.angle);
  const front = solveSegment({
    wx: xw, wy: hwMax,
    ex: L, ey: o.nose.tip * hwMax,
    dx: -Math.cos(th), dy: Math.sin(th),
    b: o.nose.kb * hwMax,
    tx: L - 12, ty: o.n12 / 2,
  });

  // Lookup table of the rail line, tail corner to nose, in template units
  // (x / L, y / half width). Sampling evenly along each curve packs points
  // into the round ends, where the width changes fastest.
  const xi = new Float64Array(2 * LUT + 1);
  const eta = new Float64Array(2 * LUT + 1);
  for (let i = 0; i <= LUT; i++) {
    const t = 1 - i / LUT;
    xi[i] = bez(rear.x[0], rear.x[1], rear.x[2], rear.x[3], t) / L;
    eta[i] = bez(rear.y[0], rear.y[1], rear.y[2], rear.y[3], t) / hwMax;
  }
  for (let i = 1; i <= LUT; i++) {
    const t = i / LUT;
    xi[LUT + i] = bez(front.x[0], front.x[1], front.x[2], front.x[3], t) / L;
    eta[LUT + i] = bez(front.y[0], front.y[1], front.y[2], front.y[3], t) / hwMax;
  }
  for (let i = 1; i < xi.length; i++) if (xi[i] < xi[i - 1]) xi[i] = xi[i - 1];

  const last = xi.length - 1;
  // Half width as a fraction of the maximum, at a fraction of the length.
  // Behind the tail corner it holds the corner width: that strip belongs to
  // the tail cut, which edgeAt describes.
  const etaAt = (x) => {
    if (x <= xi[0]) return eta[0];
    if (x >= xi[last]) return eta[last];
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xi[mid] <= x) lo = mid;
      else hi = mid;
    }
    const span = xi[hi] - xi[lo];
    return span > 0 ? lerp(eta[lo], eta[hi], (x - xi[lo]) / span) : eta[hi];
  };

  let maxEdge = 0;
  for (let i = 0; i <= 32; i++) maxEdge = Math.max(maxEdge, edge.at((i / 32) * wc));

  return {
    etaAt,
    // Tail cut as a fraction of the length, at a fraction v of the tail block.
    edgeAt: wc > 0 ? (v) => edge.at(clamp(v, 0, 1) * wc) / L : () => 0,
    blockEta: wc / hwMax,
    maxEdgeXi: maxEdge / L,
    wpXi: xw / L,
    solve: { rear, front },
  };
}

const templates = new Map();
export function getTemplate(modelId, tailId) {
  const key = `${modelId}|${tailId}`;
  let tpl = templates.get(key);
  if (!tpl) {
    tpl = buildTemplate(MODELS[modelId], tailId);
    templates.set(key, tpl);
  }
  return tpl;
}

// ─── THE BOARD AS FUNCTIONS ─────────────────────────────────────────────────

/**
 * Everything about one board as plain functions of position. spec is
 * { model, tail, length, width, thickness }.
 */
export function boardFunctions(spec) {
  const model = MODELS[spec.model];
  const L = spec.length;
  const W = spec.width;
  const T = spec.thickness;
  const tpl = getTemplate(spec.model, spec.tail);
  const hwMax = W / 2;
  const { rocker: rk, foil: fl, rail: rl, bottom: bt } = model;

  // Rocker grows with length, but slower than the length does.
  const rockerScale = Math.pow(L / model.ref.length, 0.6);
  const noseRocker = rk.nose * rockerScale;
  const tailRocker = rk.tail * rockerScale;
  const edgeLog = rl.edge.map(Math.log);

  const halfWidth = (x) => hwMax * tpl.etaAt(x / L);
  const edgeX = (v) => L * tpl.edgeAt(Math.abs(v));
  const wc = hwMax * tpl.blockEta;
  const maxEdge = L * tpl.maxEdgeXi;
  // Stations near a cut tail bend to follow the cut. The bend fades out over
  // this distance, which stays long enough that stations never cross.
  const blend = maxEdge > 0 ? Math.min(Math.max(4 * maxEdge, 6), 0.45 * L) : 0;
  const psi = (X) => (X < blend ? (1 - X / blend) * (1 - X / blend) : 0);

  const rocker = (xi) =>
    xi >= rk.flat
      ? noseRocker * Math.pow((xi - rk.flat) / (1 - rk.flat), rk.pn)
      : tailRocker * Math.pow((rk.flat - xi) / rk.flat, rk.pt);

  const foil = (xi) => {
    const end = xi >= fl.apex ? fl.nose : fl.tail;
    const u = xi >= fl.apex ? (xi - fl.apex) / (1 - fl.apex) : (fl.apex - xi) / fl.apex;
    return end.e + (1 - end.e) * Math.pow(Math.max(0, 1 - Math.pow(clamp(u, 0, 1), end.k)), end.j);
  };

  // Cross section at a fraction xi of the length and a fraction av (0 to 1) of
  // the way from the stringer to the rail. Fills out.zb (bottom), out.zd
  // (deck) and out.za (the rail apex, where the two meet).
  const out = { zb: 0, zd: 0, za: 0 };
  const section = (xi, av) => {
    const t = T * foil(xi);
    const zr = rocker(xi);
    const cs = bt.concave * bump(xi, 0.08, 0.4, 0.9);
    const cd = bt.double * bump(xi, 0.03, 0.2, 0.45);
    const vee = bt.vee * (1 - smooth(xi / bt.veeEnd));
    const belly = bt.belly * smooth((xi - 0.5) / 0.45);
    const sin = Math.sin(Math.PI * av);
    const contour = -cs * av * av + cd * sin * sin + vee * sabs(av) + belly * av * av;
    const railLine = -cs + vee + belly;
    const a = along(xi, rl.apex) * t;
    const hard = Math.exp(along(xi, edgeLog));
    out.za = zr + railLine + a;
    out.zb = zr + contour + a * (1 - Math.sqrt(Math.max(0, 1 - Math.pow(av, hard))));
    out.zd = out.za + (zr + t - out.za) * Math.sqrt(Math.max(0, 1 - Math.pow(av, rl.dome)));
    return out;
  };

  const fracAt = (x, y) => {
    const hw = halfWidth(x);
    return hw > 1e-6 ? clamp(Math.abs(y) / hw, 0, 1) : 0;
  };

  return {
    model, tpl, L, W, T, hwMax, wc, maxEdge, blend, psi,
    noseRocker, tailRocker,
    halfWidth, edgeX, rocker, foil, section,
    thicknessAt: (x) => T * foil(x / L),
    bottomAt: (x, y) => section(x / L, fracAt(x, y)).zb,
    deckAt: (x, y) => section(x / L, fracAt(x, y)).zd,
  };
}

// ─── MESH ───────────────────────────────────────────────────────────────────

const roundOff = (d, r) => (d >= r ? 1 : Math.sqrt(Math.max(0, 1 - (1 - d / r) * (1 - d / r))));
const TAIL_RADIUS = 0.34; // how quickly deck and bottom close at the tail edge
const NOSE_RADIUS = 0.3;

/**
 * The board as a closed triangle mesh, with its volume and key measurements.
 *
 * The grid has nu + 1 stations along the length. Each station is a loop: the
 * bottom from the left rail to the right rail, then the deck back again.
 * Stations bunch up at both ends, and columns bunch up at the rails, because
 * that is where the surface turns tightly.
 */
export function buildBoard(spec, { nu = 200, nv = 56 } = {}) {
  const f = boardFunctions(spec);
  const { L, hwMax, wc, psi, halfWidth, edgeX, section } = f;
  const cols = nv + 1;
  const perRow = 2 * cols;
  const count = (nu + 1) * perRow;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const span = hwMax * TEX_PAD;

  // Column fractions, and how each column lands on the tail cut.
  const colV = new Float64Array(cols);
  const colEdge = new Float64Array(cols);
  const colG = new Float64Array(cols);
  for (let j = 0; j < cols; j++) {
    const v = Math.sin(((-1 + (2 * j) / nv) * Math.PI) / 2);
    colV[j] = v;
    const ex = wc > 0 ? edgeX(v) : 0;
    colEdge[j] = ex;
    const hwAtEdge = halfWidth(ex);
    colG[j] = wc > 0 && hwAtEdge > 1e-6 ? Math.min(1, wc / hwAtEdge) : 1;
  }

  for (let i = 0; i <= nu; i++) {
    const X = (L * (1 - Math.cos((Math.PI * i) / nu))) / 2;
    const p = psi(X);
    const close = roundOff(X, TAIL_RADIUS) * roundOff(L - X, NOSE_RADIUS);
    for (let j = 0; j < cols; j++) {
      const x = X + colEdge[j] * p;
      const frac = colV[j] * (1 + (colG[j] - 1) * p);
      const y = frac * halfWidth(x);
      const s = section(x / L, Math.abs(frac));
      const zb = s.za - (s.za - s.zb) * close;
      const zd = s.za + (s.zd - s.za) * close;

      const b = i * perRow + j;
      positions[b * 3] = x;
      positions[b * 3 + 1] = y;
      positions[b * 3 + 2] = zb;
      uvs[b * 2] = x / L;
      uvs[b * 2 + 1] = 0.25 - 0.25 * (y / span);

      const d = i * perRow + cols + (nv - j);
      positions[d * 3] = x;
      positions[d * 3 + 1] = y;
      positions[d * 3 + 2] = zd;
      uvs[d * 2] = x / L;
      uvs[d * 2 + 1] = 0.75 + 0.25 * (y / span);
    }
  }

  const indices = new Uint32Array(nu * 2 * nv * 6);
  let k = 0;
  for (let i = 0; i < nu; i++) {
    for (let strip = 0; strip < 2; strip++) {
      for (let j = 0; j < nv; j++) {
        const a = i * perRow + strip * cols + j;
        const b = a + 1;
        const c = a + perRow;
        const d = c + 1;
        indices[k++] = a; indices[k++] = b; indices[k++] = c;
        indices[k++] = b; indices[k++] = d; indices[k++] = c;
      }
    }
  }

  // Deck and bottom share their points along both rails and at both ends, but
  // need separate texture coordinates there. Normals are summed per shared
  // point so the light rolls over those seams without a crease.
  const shared = (v) => {
    const i = Math.floor(v / perRow);
    const p = v - i * perRow;
    if (p < cols) return v;
    const j = nv - (p - cols);
    return i === 0 || i === nu || j === 0 || j === nv ? i * perRow + j : v;
  };
  const acc = new Float64Array(count * 3);
  let volume = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    volume += (ax * nx + ay * ny + az * nz) / 6;
    for (let m = 0; m < 3; m++) {
      const s = shared(indices[t + m]) * 3;
      acc[s] += nx; acc[s + 1] += ny; acc[s + 2] += nz;
    }
  }
  const normals = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) {
    const s = shared(v) * 3;
    const len = Math.hypot(acc[s], acc[s + 1], acc[s + 2]) || 1;
    normals[v * 3] = acc[s] / len;
    normals[v * 3 + 1] = acc[s + 1] / len;
    normals[v * 3 + 2] = acc[s + 2] / len;
  }

  return { positions, normals, uvs, indices, volumeLitres: volume * IN3_TO_LITRES, fns: f };
}

let lastBoard = null;

/**
 * The full mesh for a spec, remembered until the spec changes. The page and
 * the 3D view both ask for it, and only the first to ask pays for the build.
 * It also keeps the vertex arrays out of React props: in development React
 * logs every prop that changes, and walking 70,000 numbers a time made the
 * sliders crawl.
 */
export function boardFor({ model, tail, length, width, thickness }) {
  const key = `${model}|${tail}|${length}|${width}|${thickness}`;
  if (lastBoard?.key !== key) lastBoard = { key, board: buildBoard({ model, tail, length, width, thickness }) };
  return lastBoard.board;
}

// ─── MEASUREMENTS AND 2D CURVES ─────────────────────────────────────────────

/** The numbers a shaper reads off a board, from a spec. */
export const measure = (spec) => measuresOf(buildBoard(spec, { nu: 140, nv: 36 }));

/** The same numbers from a board that is already built. */
export function measuresOf(board) {
  const f = board.fns;
  return {
    volume: board.volumeLitres,
    noseWidth: 2 * f.halfWidth(f.L - 12),
    tailWidth: 2 * f.halfWidth(12),
    widePoint: f.tpl.wpXi * f.L - f.L / 2,
    noseRocker: f.noseRocker,
    tailRocker: f.tailRocker,
    tailBlock: 2 * f.wc,
    noseThickness: f.thicknessAt(f.L - 12),
    tailThickness: f.thicknessAt(12),
  };
}

/**
 * One half of the plan shape as [x, y] points: from the stringer along the
 * tail cut to the corner, then up the rail to the nose.
 */
export function outlineHalf(spec, n = 120) {
  const f = boardFunctions(spec);
  const pts = [];
  if (f.wc > 0) {
    const steps = 28;
    for (let i = 0; i < steps; i++) {
      // Bunch points toward the corner, where a squash tail turns.
      const v = Math.sin(((i / steps) * Math.PI) / 2);
      pts.push([f.edgeX(v), v * f.wc]);
    }
  }
  const corner = f.edgeX(1);
  for (let i = 0; i <= n; i++) {
    const X = (f.L * (1 - Math.cos((Math.PI * i) / n))) / 2;
    const x = X + (f.wc > 0 ? corner * f.psi(X) : 0);
    pts.push([x, f.halfWidth(x)]);
  }
  return pts;
}

/** Side view along the stringer: bottom and deck heights at n + 1 stations. */
export function profile(spec, n = 120) {
  const f = boardFunctions(spec);
  // Start where the stringer starts, which on a swallow tail is the notch.
  const start = f.edgeX(0);
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const X = (f.L * (1 - Math.cos((Math.PI * i) / n))) / 2;
    const x = start + (X * (f.L - start)) / f.L;
    const s = f.section(x / f.L, 0);
    const close = roundOff(x - start, TAIL_RADIUS) * roundOff(f.L - x, NOSE_RADIUS);
    rows.push({ x, bottom: s.za - (s.za - s.zb) * close, deck: s.za + (s.zd - s.za) * close });
  }
  return rows;
}
