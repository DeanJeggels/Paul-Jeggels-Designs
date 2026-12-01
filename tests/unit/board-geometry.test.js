// Checks on the 3D builder's shape maths. Run with: npm test
//
// The volume ratios are pinned to real production boards. Each ratio is the
// litres a maker lists, divided by the board's length x width x thickness as a
// box. Read from the makers' own pages on 1 Dec 2026:
//   Pyzel Shadow 5'10 x 18 3/4 x 2 5/16, 26.6 L                       -> 0.535
//   Lost Driver 3.0 6'0 x 19 x 2.48, 29.5 L                            -> 0.531
//   Lost Mini Driver 5'10 x 19.38 x 2.45, 30.0 L                       -> 0.551
//   Lost Puddle Fish 5'8 x 21.25 x 2.53, 34.62 L                       -> 0.578
//   Lost Step Driver 6'8 x 20.25 x 2.75, 39.0 L                        -> 0.534
// No maker's figure was read for a mid-length or a longboard, so those two
// ranges are a looser guard, not a calibration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, MODEL_ORDER, TAILS, FIN_SETUPS } from '../../src/builder/models.js';
import { buildBoard, boardFunctions, measure, measuresOf, outlineHalf, profile } from '../../src/builder/geometry.js';
import { buildFins, finLayout } from '../../src/builder/fins.js';

const IN3_TO_LITRES = 0.016387064;
const RATIO = {
  shortboard: [0.525, 0.54],
  hybrid: [0.54, 0.56],
  fish: [0.565, 0.59],
  stepup: [0.52, 0.54],
  midlength: [0.56, 0.59],
  longboard: [0.58, 0.62],
};

const specOf = (id, tail) => ({ model: id, tail: tail || MODELS[id].defaultTail, ...MODELS[id].ref });
const every = () => MODEL_ORDER.flatMap((id) => MODELS[id].tails.map((tail) => [id, tail]));

test('every model and tail the builder offers is defined', () => {
  for (const id of MODEL_ORDER) {
    const m = MODELS[id];
    assert.ok(m.tails.includes(m.defaultTail), `${id}: default tail is on its list`);
    assert.ok(m.fins.includes(m.defaultFins), `${id}: default fins are on its list`);
    for (const t of m.tails) assert.ok(TAILS[t], `${id}: tail ${t}`);
    for (const f of m.fins) assert.ok(FIN_SETUPS[f], `${id}: fins ${f}`);
    for (const k of ['length', 'width', 'thickness']) {
      assert.ok(m.ref[k] >= m.range[k][0] && m.ref[k] <= m.range[k][1], `${id}: standard ${k} is inside its range`);
    }
  }
});

test('the mesh is exactly the length, width and thickness asked for', () => {
  for (const [id, tail] of every()) {
    const spec = specOf(id, tail);
    const { positions, fns } = buildBoard(spec);
    let minX = Infinity, maxX = -Infinity, maxY = -Infinity, minY = Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      assert.ok(Number.isFinite(positions[i]) && Number.isFinite(positions[i + 1]) && Number.isFinite(positions[i + 2]), `${id}/${tail}: finite`);
      minX = Math.min(minX, positions[i]); maxX = Math.max(maxX, positions[i]);
      minY = Math.min(minY, positions[i + 1]); maxY = Math.max(maxY, positions[i + 1]);
    }
    assert.ok(Math.abs(maxX - minX - spec.length) < 0.01, `${id}/${tail}: length ${maxX - minX}`);
    assert.ok(Math.abs(maxY - minY - spec.width) < 0.01, `${id}/${tail}: width ${maxY - minY}`);
    let thick = 0;
    for (let i = 0; i <= 600; i++) {
      const s = fns.section(i / 600, 0);
      thick = Math.max(thick, s.zd - s.zb);
    }
    assert.ok(Math.abs(thick - spec.thickness) < 0.002, `${id}/${tail}: thickness ${thick}`);
  }
});

test('nose and tail widths land on the template numbers', () => {
  for (const [id, tail] of every()) {
    const m = MODELS[id];
    const got = measure(specOf(id, tail));
    assert.ok(Math.abs(got.noseWidth - m.outline.n12) < 0.03, `${id}/${tail}: nose ${got.noseWidth}`);
    const want = m.outline.t12 * (TAILS[tail].t12k / TAILS[m.defaultTail].t12k);
    // A miss here means the outline hit its fairness limit: the tail would be drawn pinched.
    assert.ok(Math.abs(got.tailWidth - want) < 0.03, `${id}/${tail}: tail ${got.tailWidth}, wanted ${want}`);
  }
});

test('volume matches what real boards of the same size hold', () => {
  for (const id of MODEL_ORDER) {
    const spec = specOf(id);
    const litres = buildBoard(spec).volumeLitres;
    const ratio = litres / (spec.length * spec.width * spec.thickness * IN3_TO_LITRES);
    assert.ok(ratio >= RATIO[id][0] && ratio <= RATIO[id][1], `${id}: ${litres.toFixed(1)} L is a ratio of ${ratio.toFixed(4)}`);
  }
  // The Pyzel Shadow above, built here at its exact size.
  const shadow = buildBoard({ model: 'shortboard', tail: 'squash', length: 70, width: 18.75, thickness: 2.3125 }).volumeLitres;
  assert.ok(Math.abs(shadow - 26.6) < 0.5, `5'10 shortboard: ${shadow.toFixed(2)} L against a listed 26.6`);
});

test('volume follows the three dimensions', () => {
  const base = specOf('shortboard');
  const v0 = buildBoard(base).volumeLitres;
  for (const [key, add] of [['length', 6], ['width', 1], ['thickness', 0.25]]) {
    const v1 = buildBoard({ ...base, [key]: base[key] + add }).volumeLitres;
    const expected = v0 * ((base[key] + add) / base[key]);
    assert.ok(Math.abs(v1 - expected) / expected < 0.006, `${key}: ${v1.toFixed(2)} against ${expected.toFixed(2)}`);
  }
  // The quick measure used while a slider moves agrees with the full mesh.
  assert.ok(Math.abs(measure(base).volume - v0) < 0.06);
  assert.equal(measuresOf(buildBoard(base)).volume, v0);
});

test('the surface is closed and faces outward', () => {
  for (const [id, tail] of every()) {
    const { positions, normals, indices, volumeLitres } = buildBoard(specOf(id, tail), { nu: 90, nv: 28 });
    assert.ok(volumeLitres > 0, `${id}/${tail}: inside-out`);
    // Closed: the faces' area vectors cancel out.
    const sum = [0, 0, 0];
    let area = 0;
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
      const e1 = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
      const e2 = [positions[c] - positions[a], positions[c + 1] - positions[a + 1], positions[c + 2] - positions[a + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      sum[0] += n[0]; sum[1] += n[1]; sum[2] += n[2];
      area += Math.hypot(...n);
    }
    assert.ok(Math.hypot(...sum) / area < 1e-4, `${id}/${tail}: open surface (${Math.hypot(...sum) / area})`);
    for (let i = 0; i < normals.length; i += 3) {
      const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
      assert.ok(Math.abs(len - 1) < 1e-3, `${id}/${tail}: normal length ${len}`);
    }
  }
});

test('the outline is fair: one wide point, no bumps', () => {
  for (const [id, tail] of every()) {
    const spec = specOf(id, tail);
    const f = boardFunctions(spec);
    const wide = f.tpl.wpXi * f.L;
    let prev = f.halfWidth(f.edgeX(1));
    for (let x = f.edgeX(1) + 0.25; x <= f.L; x += 0.25) {
      const hw = f.halfWidth(x);
      if (x < wide - 0.3) assert.ok(hw >= prev - 1e-6, `${id}/${tail}: narrows before the wide point at ${x}`);
      if (x > wide + 0.3) assert.ok(hw <= prev + 1e-6, `${id}/${tail}: widens after the wide point at ${x}`);
      prev = hw;
    }
    // The rail never turns back outward on its way to the tail: no pinched tips.
    let slope = Infinity;
    for (let x = f.edgeX(1) + 0.3; x < wide - 1; x += 0.3) {
      const s = (f.halfWidth(x + 0.3) - f.halfWidth(x)) / 0.3;
      assert.ok(s <= slope + 0.02, `${id}/${tail}: the rail flares at ${x.toFixed(1)}`);
      slope = s;
    }
  }
});

test('2D drawings agree with the 3D shape', () => {
  for (const [id, tail] of every()) {
    const spec = specOf(id, tail);
    const half = outlineHalf(spec, 60);
    assert.ok(Math.abs(Math.max(...half.map((p) => p[0])) - spec.length) < 0.01);
    assert.ok(Math.abs(Math.max(...half.map((p) => p[1])) - spec.width / 2) < 0.02);
    const side = profile(spec, 60);
    for (const row of side) assert.ok(row.deck >= row.bottom - 1e-9, `${id}/${tail}: deck under bottom at ${row.x}`);
  }
});

test('fins sit under the board, inside the rails', () => {
  const counts = { thruster: 3, quad: 4, five: 3, twin: 2, single: 1, twoPlusOne: 3 };
  for (const id of MODEL_ORDER) {
    for (const tail of MODELS[id].tails) {
      for (const fins of MODELS[id].fins) {
        const spec = { ...specOf(id, tail), fins };
        const f = boardFunctions(spec);
        const layout = finLayout(spec, f);
        assert.equal(layout.filter((x) => !x.ghost).length, counts[fins], `${id}/${fins}`);
        if (fins === 'five') assert.equal(layout.filter((x) => x.ghost).length, 2);
        for (const fin of layout) {
          assert.ok(Math.abs(fin.y) < f.halfWidth(fin.x) - 0.5, `${id}/${tail}/${fins}: fin outside the rail`);
          // Ahead of the tail cut where the fin actually sits: a swallow tail is
          // cut deepest on the stringer and not at all out at the tips.
          const cut = f.wc > 0 ? f.edgeX(Math.min(1, Math.abs(fin.y) / f.wc)) : 0;
          assert.ok(fin.x > cut + 0.5, `${id}/${tail}/${fins}: fin behind the tail cut`);
        }
        const mesh = buildFins(spec, f);
        assert.equal(mesh.count, counts[fins]);
        let lowest = Infinity;
        for (let i = 0; i < mesh.positions.length; i += 3) {
          assert.ok(Number.isFinite(mesh.positions[i + 2]));
          lowest = Math.min(lowest, mesh.positions[i + 2]);
        }
        assert.ok(lowest < -3, `${id}/${fins}: fins should hang below the bottom, lowest point ${lowest}`);
      }
    }
  }
});
