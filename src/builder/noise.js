// Seeded 2D gradient noise, used to draw resin swirls. The same seed always
// gives the same swirl, so a shared design link shows the board the customer saw.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeNoise(seed) {
  const rand = mulberry32(seed * 2654435761 + 1013904223);
  const perm = new Uint8Array(512);
  const gx = new Float32Array(256);
  const gy = new Float32Array(256);
  const order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 0; i < 256; i++) {
    const a = rand() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  for (let i = 0; i < 512; i++) perm[i] = order[i & 255];

  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const dot = (ix, iy, x, y) => {
    const g = perm[(ix & 255) + perm[iy & 255]];
    return gx[g] * x + gy[g] * y;
  };

  // Roughly -1 to 1.
  const noise = (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fade(fx);
    const v = fade(fy);
    const a = dot(ix, iy, fx, fy);
    const b = dot(ix + 1, iy, fx - 1, fy);
    const c = dot(ix, iy + 1, fx, fy - 1);
    const d = dot(ix + 1, iy + 1, fx - 1, fy - 1);
    return (a + (b - a) * u + (c + (d - c) * u - (a + (b - a) * u)) * v) * 1.41;
  };

  // Three layers of noise, each finer and fainter than the last.
  const fbm = (x, y) => noise(x, y) * 0.57 + noise(x * 2.03 + 11.7, y * 2.03 + 4.1) * 0.29 + noise(x * 4.1 + 2.3, y * 4.1 + 19.5) * 0.14;

  return { noise, fbm };
}
