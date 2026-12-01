// The design link and the enquiry that goes to Paul. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, MODEL_ORDER } from '../../src/builder/models.js';
import { defaultState, withModel, LOOKS } from '../../src/builder/design.js';
import { toQuery, fromQuery, shareUrl, leadFields, cleanName } from '../../src/builder/share.js';
import { measure } from '../../src/builder/geometry.js';
import { feetInches, inchFraction } from '../../src/builder/format.js';

// The length limits in supabase/functions/submit-lead/index.ts.
const CAPS = { board_type: 40, length_board: 20, width_board: 20, thickness_board: 20, fin_setup: 60, glass_job: 60, notes: 5000, message: 5000 };

test('dimensions are written the way surfers write them', () => {
  assert.equal(feetInches(72), `6'0"`);
  assert.equal(feetInches(71), `5'11"`);
  assert.equal(feetInches(110), `9'2"`);
  assert.equal(inchFraction(18.75), `18 3/4"`);
  assert.equal(inchFraction(2.3125), `2 5/16"`);
  assert.equal(inchFraction(19), `19"`);
  assert.equal(inchFraction(2.5), `2 1/2"`);
  assert.equal(inchFraction(11.49, 8), `11 1/2"`);
  assert.equal(inchFraction(0.75), `3/4"`);
});

test('a design survives the trip through a link', () => {
  for (const id of MODEL_ORDER) {
    for (const look of LOOKS) {
      const m = MODELS[id];
      const state = {
        ...withModel(defaultState(), id),
        tail: m.tails[m.tails.length - 1],
        fins: m.fins[m.fins.length - 1],
        length: m.range.length[1],
        width: m.range.width[0],
        thickness: m.range.thickness[1],
        finSystem: 'futures',
        glass: 'heavy',
        deck: { ...look.deck, seed: 41, amount: 0.35, end: 'tail' },
        bottom: look.bottom,
        pinline: { on: true, color: '#22366e' },
        logo: { deck: 'tail', bottom: 'none', ink: '#f6f3ea' },
        name: "Shaped for Zoë & Co.",
        finish: 'sanded',
        finColor: '#161616',
      };
      const back = fromQuery(toQuery(state));
      assert.deepEqual(back, state, `${id} / ${look.id}`);
    }
  }
});

test('the default board round-trips, and its link is plain text', () => {
  const state = defaultState();
  assert.deepEqual(fromQuery(toQuery(state)), state);
  assert.ok(!/%/.test(toQuery(state)), `no escapes needed: ${toQuery(state)}`);
  assert.ok(shareUrl(state).startsWith('https://pauljeggelsdesigns.co.za/builder/?m=shortboard'));
});

test('a link from anywhere cannot push the board out of range', () => {
  assert.equal(fromQuery(''), null);
  assert.equal(fromQuery('?utm_source=google_ads&gclid=abc'), null, 'an ad click with no design keeps the default board');
  assert.equal(fromQuery('?m=jetski'), null);

  const wild = fromQuery('?m=shortboard&l=9999&w=-4&t=abc&tl=fish&f=single&fs=x&g=y&d=plaid-zz.<script>.1-900-7-q&b=nope&p=red&lg=moon.huge.xyz&fi=q&fc=%23fff');
  const m = MODELS.shortboard;
  assert.equal(wild.length, m.range.length[1]);
  assert.equal(wild.width, m.ref.width);
  assert.equal(wild.thickness, m.ref.thickness);
  assert.equal(wild.tail, m.defaultTail, 'a fish tail is not offered on the shortboard');
  assert.equal(wild.fins, m.defaultFins);
  assert.equal(wild.finSystem, 'paul');
  assert.equal(wild.glass, 'paul');
  assert.deepEqual(wild.deck, defaultState().deck);
  assert.deepEqual(wild.bottom, defaultState().bottom);
  assert.deepEqual(wild.logo, defaultState().logo);
  assert.equal(wild.pinline.color, defaultState().pinline.color);
  assert.equal(wild.finish, 'gloss');
  assert.equal(wild.finColor, defaultState().finColor);

  const snapped = fromQuery('?m=fish&l=67.6&w=20.8&t=2.51');
  assert.equal(snapped.length, 68);
  assert.equal(snapped.width, 20.75);
  assert.equal(snapped.thickness, 2.5);
});

test('a name on the stringer is plain text and short', () => {
  assert.equal(cleanName('For <b>Dean</b>'), 'For bDeanb');
  assert.equal(cleanName('José & Thandiwe, 2026!'), 'José & Thandiwe, 2026!');
  assert.equal(cleanName('x'.repeat(200)).length, 28);
  assert.equal(cleanName(null), '');
  assert.equal(fromQuery('?m=fish&n=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E').name, 'img srcx onerroralert1');
});

test('the enquiry fits the fields the lead function accepts', () => {
  const allowed = Object.keys(CAPS);
  for (const id of MODEL_ORDER) {
    for (const fins of MODELS[id].fins) {
      const state = {
        ...withModel(defaultState(), id),
        fins,
        finSystem: 'glass',
        glass: 'heavy',
        deck: LOOKS.find((l) => l.id === 'swirl').deck,
        pinline: { on: true, color: '#22366e' },
        name: 'W'.repeat(28),
      };
      const fields = leadFields(state, measure(state), { notes: 'n'.repeat(2060), artName: 'a'.repeat(60) });
      assert.deepEqual(Object.keys(fields).sort(), allowed.slice().sort());
      for (const [key, cap] of Object.entries(CAPS)) {
        assert.ok(fields[key].length > 0 && fields[key].length <= cap, `${id}/${fins}: ${key} is ${fields[key].length} of ${cap}`);
      }
      assert.equal(fields.board_type, id);
      // Paul's email joins the lines into one paragraph: each must end a sentence, and the link must come last.
      const lines = fields.notes.split('\n');
      for (const line of lines.slice(0, -1)) assert.match(line, /[.!?n]$/, `line should end its sentence: ${line.slice(0, 60)}`);
      assert.match(lines[0], /^Board: .+ L, .+ tail, .+\.$/);
      assert.match(lines[1], /^As drawn: nose .+ and tail .+ wide, measured 12" from each end, wide point .+, rocker about .+\.$/);
      // The link at the end of the note rebuilds this board.
      const link = fields.notes.match(/Open this design: (\S+)$/)[1];
      assert.deepEqual(fromQuery(new URL(link).search), state);
      assert.ok(!/#[0-9a-f]{6}/i.test(fields.notes.replace(link, '')), 'colours are named, not given as codes');
    }
  }
});
