// The look of the board: resin colours, colour layouts, ready-made looks and
// the starting state. Plain data, no drawing.
import { MODELS } from './models.js';

// The colour of a blank under clear glass.
export const FOAM = '#f4f1e8';

// 'clear' means no colour at all: the foam shows through the glass.
export const PALETTE = [
  ['clear', 'Clear'],
  ['#f3ead7', 'Cream'],
  ['#f2c14e', 'Butter'],
  ['#f29f3d', 'Mango'],
  ['#e2572b', 'Burnt orange'],
  ['#c8452f', 'Red'],
  ['#a8324a', 'Berry'],
  ['#f2a7b5', 'Pink'],
  ['#b89ad6', 'Lilac'],
  ['#6d4aa8', 'Plum'],
  ['#22366e', 'Navy'],
  ['#2f6fb5', 'Blue'],
  ['#1f8a9c', 'Teal'],
  ['#7fd0c7', 'Seafoam'],
  ['#9fc59a', 'Sage'],
  ['#2f6b4f', 'Forest'],
  ['#8a8f6a', 'Olive'],
  ['#b9b4a8', 'Stone'],
  ['#4a4a4a', 'Charcoal'],
  ['#161616', 'Black'],
];

/** What to show for a colour on screen: clear shows as bare foam. */
export const swatchFill = (c) => (c === 'clear' ? FOAM : c);

// Each layout names the colours it uses, and the one slider it has, if any.
export const LAYOUTS = {
  clear: { name: 'Clear', colors: [] },
  tint: { name: 'Tint', colors: ['Colour'] },
  rails: { name: 'Rails', colors: ['Rails', 'Panel'], amount: 'Rail width' },
  bands: { name: 'Bands', colors: ['Outer band', 'Inner band'], amount: 'Band width' },
  fade: { name: 'Fade', colors: ['Tail end', 'Nose end'] },
  dip: { name: 'Dip', colors: ['Dip', 'Line'], amount: 'How far up', end: true },
  stripes: { name: 'Stripes', colors: ['Stripe', 'Pinstripes'], amount: 'Stripe width' },
  swirl: { name: 'Swirl', colors: ['Colour 1', 'Colour 2', 'Colour 3'], seed: true },
};

const lerp = (a, b, t) => a + (b - a) * t;

/**
 * The real sizes, in inches, behind a layout's one slider. The painter draws from these and the spec sheet prints
 * them, so what Paul reads is what the customer saw.
 */
export function layoutSizes(look) {
  const a = look.amount ?? 0.5;
  return {
    rail: lerp(1.1, 3.4, a), // rails: width of the coloured rail
    bandMargin: 0.85, // bands: clear strip between the edge and the outer band
    band: lerp(1, 2.5, a), // bands: width of each band
    dipReach: lerp(0.14, 0.62, a), // dip: how far along the board, as a share of its length
    dipLine: 0.75, // dip: width of the line along its edge
    stripe: lerp(1.2, 5.5, a), // stripes: width of the centre stripe
    pinstripe: 0.42, // stripes: width of each pinstripe
    pinstripeGap: 0.5, // stripes: gap between the stripe and each pinstripe
  };
}

/** How far in from the edge a pinline sits for this look, in inches. */
export function pinlineInset(look) {
  const s = layoutSizes(look);
  if (look.layout === 'rails') return s.rail;
  if (look.layout === 'bands') return s.bandMargin + 2 * s.band;
  return 1.4;
}

export const PINLINE_WIDTH = 0.14;
export const LAP = 1.15; // how far a tinted lamination wraps onto the other side
export const RAIL_WRAP_MAX = 1.6; // a rail colour wraps no further than this onto the bottom

export const LOGO_SPOTS = [
  ['nose', 'Nose'],
  ['mid', 'Middle'],
  ['tail', 'Tail'],
  ['none', 'None'],
];

export const INKS = [
  ['#141414', 'Black'],
  ['#f6f3ea', 'White'],
  ['#0e7490', 'Teal'],
  ['#c8452f', 'Red'],
];

export const FIN_COLORS = [
  ['#8d949a', 'Smoke'],
  ['#f4f1ea', 'White'],
  ['#161616', 'Black'],
  ['#1f8a9c', 'Teal'],
  ['#e2572b', 'Orange'],
];

/** A colour in words, for the note that goes to Paul. One picked by hand keeps its code. */
export const colorName = (c) => [...PALETTE, ...INKS, ...FIN_COLORS].find(([hex]) => hex === c)?.[1] || c;

const look = (layout, colors, extra = {}) => ({
  layout,
  colors: [...colors, 'clear', 'clear', 'clear'].slice(0, 3),
  amount: 0.5,
  seed: 3,
  end: 'nose',
  ...extra,
});

// Ready-made looks. Each one sets the deck, the bottom, the pinline and the
// ink, and leaves shape and size alone.
export const LOOKS = [
  { id: 'ocean', name: 'Ocean tint', deck: look('tint', ['#1f8a9c']), bottom: { same: false, ...look('clear', []) }, pinline: { on: false, color: '#141414' }, ink: '#141414' },
  { id: 'clear', name: 'Clear', deck: look('clear', []), bottom: { same: false, ...look('clear', []) }, pinline: { on: false, color: '#141414' }, ink: '#141414' },
  { id: 'rails', name: 'Black rails', deck: look('rails', ['#161616'], { amount: 0.3 }), bottom: { same: false, ...look('clear', []) }, pinline: { on: false, color: '#141414' }, ink: '#141414' },
  { id: 'retro', name: 'Retro bands', deck: look('bands', ['#e2572b', '#f2c14e'], { amount: 0.45 }), bottom: { same: false, ...look('clear', []) }, pinline: { on: false, color: '#141414' }, ink: '#141414' },
  { id: 'plum', name: 'Plum tint', deck: look('tint', ['#6d4aa8']), bottom: { same: true, ...look('clear', []) }, pinline: { on: false, color: '#141414' }, ink: '#141414' },
  { id: 'swirl', name: 'Resin swirl', deck: look('swirl', ['#1f8a9c', '#f3ead7', '#22366e'], { seed: 5 }), bottom: { same: false, ...look('clear', []) }, pinline: { on: false, color: '#141414' }, ink: '#f6f3ea' },
  { id: 'sunset', name: 'Sunset fade', deck: look('fade', ['#e2572b', '#f2c14e']), bottom: { same: false, ...look('clear', []) }, pinline: { on: true, color: '#141414' }, ink: '#141414' },
  { id: 'dip', name: 'Navy dip', deck: look('dip', ['#22366e', '#f2c14e'], { amount: 0.3 }), bottom: { same: false, ...look('clear', []) }, pinline: { on: false, color: '#141414' }, ink: '#141414' },
];

/** The board a visitor sees first, or the starting point for another shape. */
export function defaultState(modelId = 'shortboard') {
  const m = MODELS[modelId];
  return {
    model: modelId,
    tail: m.defaultTail,
    fins: m.defaultFins,
    length: m.ref.length,
    width: m.ref.width,
    thickness: m.ref.thickness,
    finSystem: 'paul',
    glass: 'paul',
    deck: look('tint', ['#1f8a9c']),
    bottom: { same: false, ...look('clear', []) },
    pinline: { on: false, color: '#141414' },
    logo: { deck: 'nose', bottom: 'large', ink: '#141414' },
    name: '',
    finish: 'gloss',
    finColor: '#8d949a',
  };
}

/** Change shape: new dimensions, tail and fins, same colours. */
export function withModel(state, modelId) {
  const m = MODELS[modelId];
  return {
    ...state,
    model: modelId,
    tail: m.defaultTail,
    fins: m.defaultFins,
    length: m.ref.length,
    width: m.ref.width,
    thickness: m.ref.thickness,
  };
}

/** A look in plain words, for the note that goes to Paul. */
export function describeLook(l) {
  const layout = LAYOUTS[l.layout];
  if (!layout.colors.length) return 'Clear';
  const parts = layout.colors.map((label, i) => `${label.toLowerCase()} ${colorName(l.colors[i]).toLowerCase()}`);
  const end = layout.end ? ` from the ${l.end}` : '';
  return `${layout.name}${end} (${parts.join(', ')})`;
}
