// The description of a board that the builder sends for the PDF spec sheet. Run with: npm test
//
// The lead function cuts anything too long and drops anything it does not know
// (supabase/functions/submit-lead/specSheet.ts). These limits are that file's, repeated here so that npm test catches a
// sheet that would be cut. The function's own tests check the same thing from its side.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, MODEL_ORDER } from '../../src/builder/models.js';
import { defaultState, withModel, LOOKS, LAYOUTS } from '../../src/builder/design.js';
import { measure } from '../../src/builder/geometry.js';
import { buildSheet } from '../../src/builder/specSheet.js';

const LIMITS = { title: 160, heading: 80, label: 60, value: 300, cell: 28, caption: 110, paragraph: 2000, blocks: 60, rows: 30, colors: 8, tableRows: 18, columns: 6, characters: 40_000 };
const PICTURES = ['view', 'deck', 'bottom', 'drawing', 'fins'];
const surfer = { height: '180', weight: '78', level: 'most of my life', waves: 'all', notes: 'n'.repeat(1900) };
const art = { name: 'a'.repeat(60), side: 'bottom', x: 0.4, y: -0.3, size: 1.6, rot: -180, blend: false };

function check(sheet, where) {
  assert.ok(sheet.title && sheet.title.length <= LIMITS.title, `${where}: title`);
  assert.ok(sheet.blocks.length <= LIMITS.blocks, `${where}: ${sheet.blocks.length} blocks`);
  assert.ok(JSON.stringify(sheet).length <= LIMITS.characters, `${where}: ${JSON.stringify(sheet).length} characters`);
  for (const b of sheet.blocks) {
    if (b.t === 'h') assert.ok(b.text && b.text.length <= LIMITS.heading, `${where}: heading ${b.text}`);
    else if (b.t === 'p') assert.ok(b.text && b.text.length <= LIMITS.paragraph, `${where}: paragraph`);
    else if (b.t === 'img') assert.ok(PICTURES.includes(b.key) && b.caption.length <= LIMITS.caption, `${where}: picture ${b.key}`);
    else if (b.t === 'rows') {
      assert.ok(b.rows.length && b.rows.length <= LIMITS.rows && (b.cols === 1 || b.cols === 2), `${where}: rows`);
      for (const [label, value] of b.rows) {
        assert.ok(label && label.length <= LIMITS.label, `${where}: label "${label}"`);
        assert.ok(value && value.length <= LIMITS.value, `${where}: value of "${label}" is ${String(value).length} long`);
      }
    } else if (b.t === 'colors') {
      assert.ok(b.items.length && b.items.length <= LIMITS.colors, `${where}: colours`);
      for (const c of b.items) {
        assert.ok(c.label && c.name, `${where}: a colour needs a label and a name`);
        assert.ok(c.hex === 'clear' || /^#[0-9a-f]{6}$/.test(c.hex), `${where}: colour code ${c.hex}`);
      }
    } else if (b.t === 'table') {
      assert.ok(b.head.length >= 2 && b.head.length <= LIMITS.columns && b.rows.length && b.rows.length <= LIMITS.tableRows, `${where}: table`);
      for (const row of [b.head, ...b.rows]) {
        assert.equal(row.length, b.head.length, `${where}: a table row of the wrong width`);
        for (const cell of row) assert.ok(cell && cell.length <= LIMITS.cell, `${where}: table cell "${cell}"`);
      }
    } else assert.equal(b.t, 'break', `${where}: unknown block ${b.t}`);
  }
}

test('every shape, tail, fin set-up and colour layout gives a sheet the lead function will take whole', () => {
  for (const id of MODEL_ORDER) {
    const m = MODELS[id];
    for (const tail of m.tails) {
      for (const fins of m.fins) {
        for (const look of LOOKS) {
          const state = {
            ...withModel(defaultState(), id), tail, fins,
            length: m.range.length[1], width: m.range.width[1], thickness: m.range.thickness[1],
            deck: { ...look.deck, amount: 1 }, bottom: { same: false, ...look.deck, end: 'tail', amount: 0 },
            pinline: { on: true, color: '#a1b2c3' }, name: 'W'.repeat(28), finColor: '#0a0b0c',
          };
          check(buildSheet(state, measure(state), surfer, art), `${id}/${tail}/${fins}/${look.id}`);
        }
      }
    }
  }
});

test('the sheet says what the customer chose, with a code for every colour', () => {
  const look = LOOKS.find((l) => l.id === 'retro');
  const state = { ...withModel(defaultState(), 'fish'), fins: 'quad', finSystem: 'futures', glass: 'strong', deck: look.deck, pinline: { on: true, color: '#22366e' }, name: 'Shaped for Dean', finColor: '#3a7bd5' };
  const sheet = buildSheet(state, measure(state), { height: '180', weight: '78', level: 'a few years', waves: 'point_break', notes: 'Mostly Supers.' }, null);
  assert.equal(sheet.title, `Fish 5'8" x 20 3/4" x 2 1/2", 33.3 L`);
  const rows = Object.fromEntries(sheet.blocks.filter((b) => b.t === 'rows').flatMap((b) => b.rows));
  assert.equal(rows.Length, `5'8" (172.7 cm)`);
  assert.equal(rows.Thickness, `2 1/2" (6.4 cm) at the thickest point`);
  assert.equal(rows.Volume, '33.3 litres');
  assert.equal(rows['Fin set-up'], 'Quad (4 fins)');
  assert.equal(rows['Fin system'], 'Futures');
  assert.equal(rows['Glass job'], '4+4oz deck (stronger)');
  assert.equal(rows['Name on the stringer'], 'Shaped for Dean');
  assert.equal(rows.Height, '180 cm');
  assert.equal(rows.Surfs, 'Point or reef breaks');
  assert.match(rows.Tail, /^Fish, tips 10 1\/8" \(25\.8 cm\) apart$/);
  const colours = sheet.blocks.filter((b) => b.t === 'colors').flatMap((b) => b.items);
  assert.deepEqual(colours.find((c) => c.label === 'Outer band'), { label: 'Outer band', name: 'Burnt orange', hex: '#e2572b' });
  assert.deepEqual(colours.find((c) => c.label === 'Pinline'), { label: 'Pinline', name: 'Navy', hex: '#22366e' });
  // A colour the customer mixed themselves has no name, only its code.
  assert.deepEqual(colours.find((c) => c.label === 'Fins'), { label: 'Fins', name: 'Own colour', hex: '#3a7bd5' });
  // Clear is said as clear, never as a white: black rails round a clear panel.
  const rails = { ...state, deck: LOOKS.find((l) => l.id === 'rails').deck };
  const panel = buildSheet(rails, measure(rails)).blocks.filter((x) => x.t === 'colors').flatMap((x) => x.items).find((c) => c.label === 'Panel');
  assert.deepEqual(panel, { label: 'Panel', name: 'Clear', hex: 'clear' });
  // The fin table has one row for each pair on a quad, and the pictures are asked for in order.
  const fins = sheet.blocks.find((b) => b.t === 'table' && b.head[0] === 'Fin');
  assert.deepEqual(fins.rows.map((r) => r[0]), ['Front fins (pair)', 'Rear fins (pair)']);
  assert.deepEqual(sheet.blocks.filter((b) => b.t === 'img').map((b) => b.key), ['view', 'deck', 'bottom', 'drawing', 'fins']);
});

test('every colour layout is described', () => {
  for (const id of Object.keys(LAYOUTS)) {
    const state = { ...defaultState(), deck: { layout: id, colors: ['#1f8a9c', '#f2c14e', '#22366e'], amount: 0.5, seed: 7, end: 'tail' } };
    const sheet = buildSheet(state, measure(state));
    const deck = sheet.blocks[sheet.blocks.findIndex((b) => b.t === 'h' && b.text === 'Deck') + 2];
    assert.equal(deck.rows[0][1], LAYOUTS[id].name);
    assert.ok(id === 'clear' ? deck.rows.length === 2 : deck.rows.length >= 2, `${id}: say more than its name`);
  }
});
