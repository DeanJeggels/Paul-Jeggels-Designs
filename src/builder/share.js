// Turns a design into a link and back, and into the enquiry that goes to Paul.
// The link is the only record of the design: nothing is stored on a server, so
// opening the link rebuilds the same board.
import { MODELS, TAILS, FIN_SETUPS, FIN_SYSTEMS, GLASS_JOBS, STEPS } from './models.js';
import { LAYOUTS, LOGO_SPOTS, defaultState, describeLook, colorName } from './design.js';
import { feetInches, inchFraction, litres, dims } from './format.js';

const HEX = /^[0-9a-f]{6}$/i;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const snap = (v, step) => Math.round(v / step) * step;

const packColor = (c) => (c === 'clear' ? 'x' : c.slice(1));
const readColor = (s, fallback) => (s === 'x' ? 'clear' : HEX.test(s || '') ? `#${s.toLowerCase()}` : fallback);

// Joined with characters a link never has to escape.
const packLook = (l) => [l.layout, l.colors.map(packColor).join('.'), Math.round(l.amount * 100), l.seed, l.end === 'tail' ? 't' : 'n'].join('-');

function readLook(str, fallback) {
  const [layout, colors = '', amount, seed, end] = (str || '').split('-');
  if (!LAYOUTS[layout]) return fallback;
  const cs = colors.split('.');
  return {
    layout,
    colors: fallback.colors.map((c, i) => readColor(cs[i], c)),
    amount: clamp(Number(amount) / 100 || 0, 0, 1),
    seed: clamp(Math.round(Number(seed)) || 1, 1, 999),
    end: end === 't' ? 'tail' : 'nose',
  };
}

/** The design as a query string, without the leading "?". */
export function toQuery(s) {
  const q = new URLSearchParams();
  q.set('m', s.model);
  q.set('l', String(s.length));
  q.set('w', String(s.width));
  q.set('t', String(s.thickness));
  q.set('tl', s.tail);
  q.set('f', s.fins);
  q.set('fs', s.finSystem);
  q.set('g', s.glass);
  q.set('d', packLook(s.deck));
  q.set('b', s.bottom.same ? 'same' : packLook(s.bottom));
  if (s.pinline.on) q.set('p', packColor(s.pinline.color));
  q.set('lg', [s.logo.deck, s.logo.bottom, packColor(s.logo.ink)].join('.'));
  if (s.name) q.set('n', s.name);
  q.set('fi', s.finish === 'sanded' ? 's' : 'g');
  q.set('fc', packColor(s.finColor));
  return q.toString();
}

// Only the characters a name on a stringer needs. This text is drawn on the
// board and sent to Paul, and it can arrive from a link someone else made.
export const cleanName = (raw) => String(raw || '').replace(/[^\p{L}\p{N} .,'&!-]/gu, '').slice(0, 28);

/** A design from a query string. Anything missing or out of range falls back to that shape's default. */
export function fromQuery(search) {
  const q = new URLSearchParams(search);
  const model = MODELS[q.get('m')] ? q.get('m') : null;
  if (!model) return null;
  const m = MODELS[model];
  const base = defaultState(model);
  const num = (key, field) => {
    const v = Number(q.get(key));
    if (!Number.isFinite(v) || v <= 0) return base[field];
    return clamp(snap(v, STEPS[field]), m.range[field][0], m.range[field][1]);
  };
  const logo = (q.get('lg') || '').split('.');
  const spots = LOGO_SPOTS.map(([id]) => id);
  return {
    ...base,
    length: num('l', 'length'),
    width: num('w', 'width'),
    thickness: num('t', 'thickness'),
    tail: m.tails.includes(q.get('tl')) ? q.get('tl') : base.tail,
    fins: m.fins.includes(q.get('f')) ? q.get('f') : base.fins,
    finSystem: FIN_SYSTEMS.some((x) => x.id === q.get('fs')) ? q.get('fs') : base.finSystem,
    glass: GLASS_JOBS.some((x) => x.id === q.get('g')) ? q.get('g') : base.glass,
    deck: readLook(q.get('d'), base.deck),
    bottom: q.get('b') === 'same' ? { ...base.bottom, same: true } : { same: false, ...readLook(q.get('b'), base.bottom) },
    pinline: q.has('p') ? { on: true, color: readColor(q.get('p'), base.pinline.color) } : base.pinline,
    logo: {
      deck: spots.includes(logo[0]) ? logo[0] : base.logo.deck,
      bottom: logo[1] === 'large' || logo[1] === 'none' ? logo[1] : base.logo.bottom,
      ink: readColor(logo[2], base.logo.ink),
    },
    name: cleanName(q.get('n')),
    finish: q.get('fi') === 's' ? 'sanded' : 'gloss',
    finColor: readColor(q.get('fc'), base.finColor),
  };
}

export const shareUrl = (state, origin = 'https://pauljeggelsdesigns.co.za') => `${origin}/builder/?${toQuery(state)}`;

const label = (list, id) => list.find((x) => x.id === id)?.label || '';

/** One line that says what the board is. */
export function headline(state, measures) {
  return `${MODELS[state.model].name} ${dims(state)}, ${litres(measures.volume)} L, ${TAILS[state.tail].name.toLowerCase()} tail, ${FIN_SETUPS[state.fins].name.toLowerCase()}`;
}

/**
 * The enquiry for the submit-lead function. Only fields that function already
 * accepts are used, so nothing on the server has to change: the dimensions go
 * in their own columns and the rest of the design goes in the notes.
 */
export function leadFields(state, measures, { notes, artName } = {}) {
  const wide = measures.widePoint;
  const cut = TAILS[state.tail].edge === 'swallow';
  // What the drawing came out at. These follow from the shape and the three
  // dimensions the customer set; they are not numbers the customer chose.
  const drawn = [
    `nose ${inchFraction(measures.noseWidth, 8)} and tail ${inchFraction(measures.tailWidth, 8)} wide, measured 12" from each end`,
    Math.abs(wide) < 0.2 ? 'wide point at centre' : `wide point ${inchFraction(Math.abs(wide), 4)} ${wide > 0 ? 'ahead of' : 'behind'} centre`,
    measures.tailBlock > 0.5 ? (cut ? `tail tips ${inchFraction(measures.tailBlock, 8)} apart` : `tail block ${inchFraction(measures.tailBlock, 8)} wide`) : null,
    `rocker about ${measures.noseRocker.toFixed(1)}" at the nose and ${measures.tailRocker.toFixed(1)}" at the tail`,
  ];
  // Paul's email runs these lines together into one paragraph, so every line
  // is a full sentence. The link goes last, with nothing after it to break it.
  const lines = [
    `Board: ${headline(state, measures)}.`,
    `As drawn: ${drawn.filter(Boolean).join(', ')}.`,
    `Deck: ${describeLook(state.deck)}.`,
    `Bottom: ${state.bottom.same ? 'Same as the deck' : describeLook(state.bottom)}.`,
    state.pinline.on ? `Pinline: ${colorName(state.pinline.color).toLowerCase()}.` : null,
    `Logo: ${state.logo.deck === 'none' ? 'none on the deck' : `${state.logo.deck === 'mid' ? 'middle' : state.logo.deck} of the deck`}, ${state.logo.bottom === 'large' ? 'large on the bottom' : 'none on the bottom'}, ${colorName(state.logo.ink).toLowerCase()} ink.`,
    `Finish: ${state.finish === 'sanded' ? 'sanded' : 'gloss polish'}. Fin colour: ${colorName(state.finColor).toLowerCase()}.`,
    state.name ? `Name on the stringer: ${state.name}.` : null,
    artName ? `The customer has their own artwork to send (${artName}).` : null,
    notes ? `From the customer: ${notes}` : null,
    `Open this design: ${shareUrl(state)}`,
  ];
  return {
    board_type: state.model,
    length_board: feetInches(state.length),
    width_board: inchFraction(state.width),
    thickness_board: inchFraction(state.thickness),
    fin_setup: `${FIN_SETUPS[state.fins].label}, ${label(FIN_SYSTEMS, state.finSystem)}`.slice(0, 60),
    glass_job: label(GLASS_JOBS, state.glass),
    notes: lines.filter(Boolean).join('\n'),
    message: `3D builder design: ${headline(state, measures)}`,
  };
}
