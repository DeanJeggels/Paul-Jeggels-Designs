// Describes a board for the spec sheet PDF that goes to Paul: every measurement the builder has, every colour with
// its name and code, the fins, and where the pictures go. Plain data, no drawing. The lead function sets it out on
// paper (supabase/functions/submit-lead/specSheet.ts) and decides for itself what it will accept, so the shapes here
// (headings, rows, colours, tables, pictures) have to stay ones that file knows.
import { MODELS, TAILS, FIN_SETUPS, FIN_SYSTEMS, GLASS_JOBS } from './models.js';
import { LAYOUTS, LAP, PINLINE_WIDTH, colorName, layoutSizes, pinlineInset } from './design.js';
import { boardFor } from './geometry.js';
import { finLayout, finSize } from './fins.js';
import { feetInches, inchFraction, litres, toCm, dims } from './format.js';

// One decimal, rounding a half up (2 1/2" is 6.4 cm, not 6.3).
const cm = (inches) => `${(Math.round(toCm(inches) * 10 + 1e-6) / 10).toFixed(1)} cm`;
const both = (inches, denom = 16) => `${inchFraction(inches, denom)} (${cm(inches)})`;
const labelOf = (list, id) => list.find((x) => x.id === id)?.label || '';
const degrees = (radians) => `${((radians * 180) / Math.PI).toFixed(1)}°`;

// A colour for the sheet. One the customer mixed themselves has no name, only its code.
const swatch = (label, c) => {
  const name = colorName(c);
  return { label, name: c === 'clear' ? 'Clear' : name === c ? 'Own colour' : name, hex: c };
};

// What one side of the board is, in words and sizes, and the colours it uses.
function lookBlocks(look, length) {
  const layout = LAYOUTS[look.layout];
  const s = layoutSizes(look);
  const rows = [['Layout', layout.name]];
  switch (look.layout) {
    case 'clear':
      rows.push(['Colour', 'None. Clear glass over the foam.']);
      break;
    case 'tint':
      rows.push(['Coverage', 'The whole side, one colour.']);
      break;
    case 'rails':
      rows.push(['Rail colour', `${both(s.rail)} in from the edge, all the way round`], ['Panel', 'Everything inside the rail colour']);
      break;
    case 'bands':
      rows.push(
        ['Bands', `Two, each ${both(s.band)} wide, following the outline`],
        ['Clear edge', `${both(s.bandMargin)} between the rail and the outer band`],
        ['Centre', 'Clear inside the inner band'],
      );
      break;
    case 'fade':
      rows.push(['Fade', 'One colour at the tail blending into the other at the nose']);
      break;
    case 'dip':
      rows.push(
        ['Dipped from', `The ${look.end}`],
        ['How far', `${both(s.dipReach * length, 4)} along the stringer (${Math.round(s.dipReach * 100)}% of the length), cut on a slant`],
        ['Line', `${both(s.dipLine)} wide along the edge of the dip`],
      );
      break;
    case 'stripes':
      rows.push(
        ['Centre stripe', `${both(s.stripe)} wide, nose to tail along the stringer`],
        ['Pinstripes', `${both(s.pinstripe)} wide, ${both(s.pinstripeGap)} out from each side of the stripe`],
      );
      break;
    case 'swirl':
      rows.push(['Swirl', `Resin swirl in three colours. Pour number ${look.seed}: the link at the end opens this exact pattern.`]);
      break;
    default:
  }
  return { rows, colors: layout.colors.map((label, i) => swatch(label, look.colors[i])) };
}

// Width, thickness and bottom rocker at stations along the board, tail to nose.
function stationRows(f) {
  const L = f.L;
  const wide = f.tpl.wpXi * L;
  const at = new Map();
  for (const d of [3, 6, 12, 18, 24]) {
    if (d > L / 2 - 4) continue;
    at.set(d, `${d}" from the tail`);
    at.set(L - d, `${d}" from the nose`);
  }
  at.set(L / 2, 'Centre');
  if (Math.abs(wide - L / 2) > 0.2) at.set(wide, 'Wide point');
  return [...at.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([x, label]) => [label, inchFraction(2 * f.halfWidth(x)), inchFraction(f.thicknessAt(x)), `${f.rocker(x / L).toFixed(2)}"`]);
}

// One row for each fin, or each pair of fins.
function finRows(state, f) {
  const fins = finLayout(state, f);
  const front = Math.max(...fins.filter((fin) => fin.side !== 0 && !fin.ghost).map((fin) => fin.x), 0);
  const seen = new Set();
  const rows = [];
  for (const fin of fins) {
    const id = `${fin.shape}|${fin.x.toFixed(2)}|${Math.abs(fin.y).toFixed(2)}|${fin.ghost}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const pair = fin.side !== 0;
    let name;
    if (fin.ghost) name = 'Spare rear boxes (pair)';
    else if (!pair) name = fin.shape === 'single' ? 'Centre fin' : 'Rear fin';
    else if (fin.shape === 'keel') name = 'Keel fins (pair)';
    else if (state.fins === 'twin') name = 'Twin fins (pair)';
    else if (state.fins === 'twoPlusOne') name = 'Side bites (pair)';
    else name = fin.x === front ? 'Front fins (pair)' : 'Rear fins (pair)';
    const size = finSize(fin);
    rows.push([
      name,
      inchFraction(fin.x, 8),
      pair ? inchFraction(f.halfWidth(fin.x) - Math.abs(fin.y), 8) : 'On the stringer',
      pair ? degrees(fin.toe) : 'None',
      pair ? degrees(fin.cant) : 'None',
      fin.ghost ? 'Box only' : `${inchFraction(size.base, 8)} x ${inchFraction(size.depth, 8)}`,
    ]);
  }
  return rows;
}

/**
 * The whole sheet.
 * @param {any} state the design (shape, size, colours)
 * @param {any} measures what geometry.js measured for it
 * @param {{ height?: string, weight?: string, level?: string, waves?: string, notes?: string }} [surfer] what the customer typed on the send step
 * @param {{ name?: string, side?: string, x: number, y: number, size: number, rot: number, blend?: boolean } | null} [art] the customer's own picture, if they added one
 */
export function buildSheet(state, measures, surfer = {}, art = null) {
  const m = MODELS[state.model];
  const f = boardFor(state).fns;
  const L = state.length;
  const tail = TAILS[state.tail];
  const wide = measures.widePoint;
  const cut = tail.edge === 'swallow';
  const blocks = [];
  const add = (...b) => blocks.push(...b);

  add({ t: 'img', key: 'view', caption: 'The board as the customer saw it in the builder.' });

  add({ t: 'h', text: 'Dimensions' }, {
    t: 'rows',
    cols: 2,
    rows: [
      ['Shape', `${m.name} (${m.tag.toLowerCase()})`],
      ['Volume', `${litres(measures.volume)} litres`],
      ['Length', `${feetInches(L)} (${cm(L)})`],
      ['Width', `${both(state.width)} at the wide point`],
      ['Thickness', `${both(state.thickness)} at the thickest point`],
      ['Wide point', Math.abs(wide) < 0.2 ? 'At centre' : `${inchFraction(Math.abs(wide), 4)} ${wide > 0 ? 'ahead of' : 'behind'} centre`],
      ['Nose width', `${both(measures.noseWidth, 8)}, 12" back from the tip`],
      ['Tail width', `${both(measures.tailWidth, 8)}, 12" up from the tail`],
      ['Nose rocker', both(measures.noseRocker, 8)],
      ['Tail rocker', both(measures.tailRocker, 8)],
      ['Thickness at nose', `${both(measures.noseThickness)}, 12" back from the tip`],
      ['Thickness at tail', `${both(measures.tailThickness)}, 12" up from the tail`],
    ],
  });

  add({ t: 'h', text: 'Tail, fins and glassing' }, {
    t: 'rows',
    cols: 2,
    rows: [
      ['Tail', measures.tailBlock > 0.5 ? `${tail.name}, ${cut ? `tips ${both(measures.tailBlock, 8)} apart` : `${both(measures.tailBlock, 8)} across the block`}` : tail.name],
      ['Fin set-up', FIN_SETUPS[state.fins].label],
      ['Fin system', labelOf(FIN_SYSTEMS, state.finSystem)],
      ['Glass job', labelOf(GLASS_JOBS, state.glass)],
      ['Finish', state.finish === 'sanded' ? 'Sanded' : 'Gloss polish'],
      ['Name on the stringer', state.name || 'None'],
    ],
  });

  const who = [
    ['Height', surfer.height ? `${surfer.height} cm` : ''],
    ['Weight', surfer.weight ? `${surfer.weight} kg` : ''],
    ['Has surfed', surfer.level || ''],
    ['Surfs', { beach_break: 'Beach breaks', point_break: 'Point or reef breaks', all: 'A bit of everything' }[surfer.waves] || ''],
  ].filter((row) => row[1]);
  if (who.length || surfer.notes) add({ t: 'h', text: 'The surfer' });
  if (who.length) add({ t: 'rows', cols: 2, rows: who });
  if (surfer.notes) add({ t: 'p', text: `In their words: ${surfer.notes}` });

  // ── Colour ────────────────────────────────────────────────────────────────
  const deck = lookBlocks(state.deck, L);
  add({ t: 'break' }, { t: 'h', text: 'Deck' }, { t: 'img', key: 'deck', caption: 'Deck, flat and to scale. Tail on the left, nose on the right.' }, { t: 'rows', cols: 1, rows: deck.rows });
  if (deck.colors.length) add({ t: 'colors', items: deck.colors });

  add({ t: 'h', text: 'Bottom' }, { t: 'img', key: 'bottom', caption: 'Bottom, flat and to scale, with the fin boxes.' });
  if (state.bottom.same) {
    add({ t: 'rows', cols: 1, rows: [['Layout', `Same as the deck: ${LAYOUTS[state.deck.layout].name}`]] });
  } else {
    const bottom = lookBlocks(state.bottom, L);
    const wraps = ['tint', 'swirl', 'fade', 'rails'].includes(state.deck.layout);
    add({ t: 'rows', cols: 1, rows: wraps ? [...bottom.rows, ['Rail lap', `The deck colour wraps about ${both(LAP)} onto the bottom rail`]] : bottom.rows });
    if (bottom.colors.length) add({ t: 'colors', items: bottom.colors });
  }

  const lines = [];
  const lineColors = [];
  if (state.pinline.on) {
    lines.push(['Pinline', `${both(PINLINE_WIDTH)} wide. ${both(pinlineInset(state.deck))} in from the edge on the deck${state.bottom.same || state.bottom.layout === state.deck.layout ? '' : `, ${both(pinlineInset(state.bottom))} on the bottom`}.`]);
    lineColors.push(swatch('Pinline', state.pinline.color));
  } else {
    lines.push(['Pinline', 'None']);
  }
  const spot = { nose: 'Near the nose', mid: 'In the middle', tail: 'Near the tail', none: 'None' }[state.logo.deck];
  lines.push(['Logo on the deck', spot], ['Logo on the bottom', state.logo.bottom === 'large' ? 'Large, across the stringer' : 'None']);
  if (state.logo.deck !== 'none' || state.logo.bottom === 'large') lineColors.push(swatch('Logo', state.logo.ink));
  lineColors.push(swatch('Fins', state.finColor));
  add({ t: 'break' }, { t: 'h', text: 'Pinline, logo and fin colour' }, { t: 'rows', cols: 1, rows: lines }, { t: 'colors', items: lineColors });

  if (art) {
    add({ t: 'h', text: "The customer's own artwork" }, {
      t: 'rows',
      cols: 2,
      rows: [
        ['File', art.name || 'Picture'],
        ['Side', art.side === 'bottom' ? 'Bottom' : 'Deck'],
        ['Along the board', `${both(art.x * L, 4)} from the tail (${Math.round(art.x * 100)}%)`],
        ['Across the board', Math.abs(art.y) < 0.01 ? 'Centred on the stringer' : `${Math.round(Math.abs(art.y) * 100)}% of the way to the rail`],
        ['Width', both(art.size * state.width, 4)],
        ['Turned', `${art.rot}°`],
        ['White areas', art.blend ? 'See-through, the board shows' : 'Solid'],
      ],
    }, { t: 'p', text: 'The pictures show where it sits. Ask the customer for the original file before printing or spraying it.' });
  }

  // ── As drawn ──────────────────────────────────────────────────────────────
  add(
    { t: 'h', text: 'Outline and profile as drawn' },
    { t: 'img', key: 'drawing', caption: 'Plan shape and side profile, to scale.' },
    { t: 'h', text: 'Width, thickness and rocker along the board' },
    { t: 'table', head: ['Station', 'Width', 'Thickness', 'Bottom rocker'], rows: stationRows(f) },
    { t: 'h', text: 'Fins as drawn' },
    { t: 'img', key: 'fins', caption: 'Tail and fins from below.' },
    { t: 'table', head: ['Fin', 'From tail', 'Off the rail', 'Toe-in', 'Cant', 'Base x depth'], rows: finRows(state, f) },
    { t: 'p', text: 'From tail is measured to the back edge of the fin. These numbers, like the outline, come from the builder\'s standard shape for this board. Paul sets the final curves and fin positions by hand.' },
  );

  return { title: `${m.name} ${dims(state)}, ${litres(measures.volume)} L`, blocks };
}
