// Fin shapes and where they sit on the board. Pure functions, inches, same
// board frame as geometry.js. Positions follow the usual shaping-bay
// measurements: distance of the fin's rear edge from the tail, distance off
// the rail, toe-in toward the nose and cant out toward the rail.

const rad = (deg) => (deg * Math.PI) / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const bez = (p, t) => {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]];
};

// Side-on fin outlines. x runs along the base from the leading edge, y is
// depth. le and te are the leading and trailing edge curves, base to tip.
const SHAPES = {
  thruster: {
    base: 4.4, thick: 0.26,
    le: [[0, 0], [0.9, 2.3], [3.2, 4.5], [5.15, 4.6]],
    te: [[4.4, 0], [4.3, 1.7], [4.55, 3.6], [5.15, 4.6]],
  },
  twin: {
    base: 4.9, thick: 0.28,
    le: [[0, 0], [0.8, 2.9], [3.2, 5.4], [5.3, 5.55]],
    te: [[4.9, 0], [4.7, 2.1], [4.8, 4.4], [5.3, 5.55]],
  },
  keel: {
    base: 6.2, thick: 0.3,
    le: [[0, 0], [1.3, 2.8], [3.9, 4.95], [6, 5]],
    te: [[6.2, 0], [6.1, 1.8], [6.35, 3.7], [6, 5]],
  },
  single: {
    base: 6.4, thick: 0.38,
    le: [[0, 0], [1.2, 4.4], [5.2, 8.8], [8.9, 9]],
    te: [[6.4, 0], [5, 2.6], [5.7, 6.8], [8.9, 9]],
  },
};

/**
 * Where each fin goes for this board. f is boardFunctions(spec).
 * Each entry: shape and scale, x of the rear edge of the base, y of the base
 * at that rear edge, toe and cant in radians, side (-1 left, 0 centre, 1 right).
 * ghost entries are empty fin boxes (the spare pair on a 5-fin board).
 */
export function finLayout(spec, f) {
  const { L } = f;
  const notch = f.edgeX(0); // depth of a swallow cut; 0 on other tails
  const fins = [];
  const pair = (shape, scale, x, off, toe, cant, ghost = false) => {
    for (const side of [1, -1]) {
      fins.push({ shape, scale, x, y: side * Math.max(0.6, f.halfWidth(x) - off), toe: rad(toe), cant: rad(cant), side, ghost });
    }
  };
  const centre = (shape, scale, x) => {
    fins.push({ shape, scale, x: Math.max(x, notch + 1), y: 0, toe: 0, cant: 0, side: 0, ghost: false });
  };

  const front = clamp(10.9 + 0.035 * (L - 72), 10.4, 12.5);
  switch (spec.fins) {
    case 'thruster':
      pair('thruster', 1, front, 1.2, 3.3, 6);
      centre('thruster', 1, 3.3 + 0.01 * (L - 72));
      break;
    case 'quad':
      pair('thruster', 1, front + 0.3, 1.2, 3.3, 6);
      pair('thruster', 0.88, 5.9, 1.85, 1.8, 4);
      break;
    case 'five':
      pair('thruster', 1, front, 1.2, 3.3, 6);
      centre('thruster', 1, 3.3 + 0.01 * (L - 72));
      pair('thruster', 0.88, 5.9, 1.85, 1.8, 4, true);
      break;
    case 'twin':
      if (f.model.keels) pair('keel', 1, 6.8, 1.55, 1.2, 2);
      else pair('twin', 1, front - 1.2, 1.35, 3.8, 6);
      break;
    case 'single':
      centre('single', L > 100 ? 1 : 0.86, clamp(0.052 * L, 4.5, 6.5));
      break;
    case 'twoPlusOne':
      centre('single', L > 100 ? 0.86 : 0.76, clamp(0.052 * L, 4.5, 6.5));
      pair('thruster', 0.8, clamp(0.11 * L + 3.2, 11.5, 15.5), 1.4, 3, 5);
      break;
    default:
  }
  return fins;
}

const NC = 12; // points along the chord
const NH = 14; // points along the depth
const ROOT = 0.3; // how far the fin runs up into the board, so no gap shows

/** All the fins of a board as one triangle mesh. */
export function buildFins(spec, f) {
  const layout = finLayout(spec, f).filter((fin) => !fin.ghost);
  const rows = NH + 2;
  const cols = NC + 1;
  const perFin = rows * cols * 2;
  const positions = new Float32Array(layout.length * perFin * 3);
  const normals = new Float32Array(layout.length * perFin * 3);
  const indices = [];

  layout.forEach((fin, n) => {
    const shape = SHAPES[fin.shape];
    const k = fin.scale;
    const s = fin.side || 1;
    const toe = fin.side ? fin.toe : 0;
    const cant = fin.side ? fin.cant : 0;
    // Chord direction (rear edge toward the nose, toed in toward the stringer),
    // the direction out toward the rail, and from those the depth and thickness axes.
    const ux = Math.cos(toe), uy = -s * Math.sin(toe);
    const wx = Math.sin(toe), wy = s * Math.cos(toe);
    const dx = wx * Math.sin(cant), dy = wy * Math.sin(cant), dz = -Math.cos(cant);
    const nx = wx * Math.cos(cant), ny = wy * Math.cos(cant), nz = Math.sin(cant);
    const base = shape.base * k;
    const start = n * perFin;

    for (let side = 0; side < 2; side++) {
      const sign = side ? -1 : 1;
      for (let r = 0; r < rows; r++) {
        const hp = r === 0 ? 0 : (r - 1) / NH; // row 0 is the buried root
        const le = bez(shape.le, hp);
        const te = bez(shape.te, hp);
        for (let c = 0; c < cols; c++) {
          const ct = (1 - Math.cos((Math.PI * c) / NC)) / 2;
          const cx = (le[0] + (te[0] - le[0]) * ct) * k;
          const depth = r === 0 ? -ROOT : (le[1] + (te[1] - le[1]) * ct) * k;
          const th = shape.thick * k * (1 - 0.72 * Math.pow(hp, 1.2)) * (Math.sqrt(ct) * (1 - ct)) / 0.3849;
          const bx = fin.x + ux * (base - cx);
          const by = fin.y + uy * (base - cx);
          const bz = f.bottomAt(clamp(bx, 0, f.L), by);
          const o = (start + side * rows * cols + r * cols + c) * 3;
          positions[o] = bx + dx * depth + nx * sign * th * 0.5;
          positions[o + 1] = by + dy * depth + ny * sign * th * 0.5;
          positions[o + 2] = bz + dz * depth + nz * sign * th * 0.5;
        }
      }
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < NC; c++) {
          const a = start + side * rows * cols + r * cols + c;
          const b = a + 1;
          const d = a + cols;
          const e = d + 1;
          // Wind each face so it points away from the fin's centre plane.
          const flip = (side === 0) === (s > 0);
          if (flip) indices.push(a, d, b, b, d, e);
          else indices.push(a, b, d, b, e, d);
        }
      }
    }
  });

  // Smooth normals. The two faces of a fin share their edge points, so sum
  // per position rather than per vertex.
  const sums = new Map();
  const key = (i) => `${Math.round(positions[i] * 500)}_${Math.round(positions[i + 1] * 500)}_${Math.round(positions[i + 2] * 500)}`;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const e1x = positions[b] - positions[a], e1y = positions[b + 1] - positions[a + 1], e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a], e2y = positions[c + 1] - positions[a + 1], e2z = positions[c + 2] - positions[a + 2];
    const fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
    for (const v of [a, b, c]) {
      const id = key(v);
      const sum = sums.get(id) || [0, 0, 0];
      sum[0] += fx; sum[1] += fy; sum[2] += fz;
      sums.set(id, sum);
    }
  }
  for (let i = 0; i < positions.length; i += 3) {
    const sum = sums.get(key(i)) || [0, 0, 1];
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    normals[i] = sum[0] / len; normals[i + 1] = sum[1] / len; normals[i + 2] = sum[2] / len;
  }

  return { positions, normals, indices: new Uint32Array(indices), count: layout.length };
}

/** Length of a fin's base, for drawing its box on the bottom. */
export const finBase = (fin) => SHAPES[fin.shape].base * fin.scale;

/** A fin's base length and depth in inches, for the spec sheet. */
export function finSize(fin) {
  const shape = SHAPES[fin.shape];
  return { base: shape.base * fin.scale, depth: shape.le[3][1] * fin.scale };
}
