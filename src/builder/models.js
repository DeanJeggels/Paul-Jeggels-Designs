// Board templates for the 3D builder. Every number here is in inches and
// describes the board at its reference size (ref). Changing length, width or
// thickness scales the template the way a shaper scales a plan shape, so the
// derived numbers (nose width, tail width, litres) move the way they do on a
// real board.
//
// These are sensible starting shapes, not Paul's own templates. The numbers he
// would most likely want to correct are n12 / t12 (width 12" from each end),
// widePoint, and the rocker block.

// Tail shapes. Sizes are fractions of the board's half width so one definition
// works on a narrow gun and a wide fish.
//   block   half tail width at the corners (0 for tails that close to a point)
//   flare   how much harder the rail turns in at the tail than a straight line
//           from the tail to the 12" mark would (round tails set angle: 90 instead)
//   kb      length of the curve handle at the tail end
//   t12k    how much narrower or wider this tail makes the board 12" up
export const TAILS = {
  squash: {
    name: 'Squash',
    blurb: 'The all-rounder. Loose in turns and releases cleanly.',
    edge: 'squash', block: 0.335, flare: 2.3, kb: 0.28, bulge: 0.05, radius: 0.13, t12k: 1,
  },
  square: {
    name: 'Square',
    blurb: 'The most tail area. Plenty of lift and a skatey feel.',
    edge: 'squash', block: 0.35, flare: 1.95, kb: 0.28, bulge: 0, radius: 0.035, t12k: 1.005,
  },
  diamond: {
    name: 'Diamond',
    blurb: 'Feels like a squash with a touch less area, so it pivots quicker.',
    edge: 'diamond', block: 0.335, flare: 2.5, kb: 0.28, point: 0.19, t12k: 1,
  },
  round: {
    name: 'Round',
    blurb: 'Smooth, drawn-out turns. Holds well on open faces.',
    edge: 'none', block: 0, tip: 0, angle: 90, kb: 0.5, t12k: 0.985,
  },
  roundpin: {
    name: 'Round pin',
    blurb: 'Extra hold when the wave has speed and power.',
    edge: 'none', block: 0, tip: 0, angle: 90, kb: 0.2, t12k: 0.94,
  },
  pin: {
    name: 'Pin',
    blurb: 'Maximum hold for big, steep waves.',
    edge: 'none', block: 0, tip: 0.008, flare: 1.7, kb: 0.4, t12k: 0.83,
  },
  swallow: {
    name: 'Swallow',
    blurb: 'Bite and release. Keeps a wide tail lively.',
    edge: 'swallow', block: 0.39, flare: 2.05, kb: 0.28, depth: 0.33, t12k: 1.02,
  },
  fish: {
    name: 'Fish',
    blurb: 'The classic deep swallow. Two points for hold, lots of width for speed.',
    edge: 'swallow', block: 0.49, flare: 1.75, kb: 0.3, depth: 0.6, t12k: 1.07,
  },
};

export const FIN_SETUPS = {
  thruster: { name: 'Thruster', blurb: '3 fins. Drive and control.', label: 'Thruster (3 fins)' },
  quad: { name: 'Quad', blurb: '4 fins. Speed and hold down the line.', label: 'Quad (4 fins)' },
  five: { name: '5-fin', blurb: 'Five boxes. Ride it as a thruster or a quad.', label: '5-fin (thruster or quad)' },
  twin: { name: 'Twin', blurb: '2 fins. Fast and free.', label: 'Twin fin (2 fins)' },
  single: { name: 'Single', blurb: 'One fin. Classic trim and glide.', label: 'Single fin' },
  twoPlusOne: { name: '2+1', blurb: 'Centre fin with two side bites.', label: '2+1 (centre fin, side bites)' },
};

export const FIN_SYSTEMS = [
  { id: 'paul', name: 'Not sure', label: "Paul's recommendation" },
  { id: 'fcs2', name: 'FCS II', label: 'FCS II' },
  { id: 'futures', name: 'Futures', label: 'Futures' },
  { id: 'glass', name: 'Glass-on', label: 'Glass-on fins' },
];

// Same wording the older spec form sent, so Paul's inbox reads the same.
export const GLASS_JOBS = [
  { id: 'paul', name: "Paul's call", label: "Paul's recommendation" },
  { id: 'standard', name: 'Standard', label: 'Standard (4oz)' },
  { id: 'strong', name: 'Stronger deck', label: '4+4oz deck (stronger)' },
  { id: 'heavy', name: 'Heavy duty', label: '4+4+4oz (heavy duty)' },
];

// Shared pieces of the model definitions.
const foilEnd = (e, k, j) => ({ e, k, j });

export const MODELS = {
  shortboard: {
    id: 'shortboard',
    name: 'Shortboard',
    tag: 'High performance',
    blurb: 'Fast and sharp. For surfers who are in the water often and want tight turns in good waves.',
    ref: { length: 72, width: 18.75, thickness: 2.3125 },
    range: { length: [66, 80], width: [17.5, 20.5], thickness: [2, 2.75] },
    outline: { widePoint: -1, n12: 11.5, t12: 14.25, nose: { angle: 40, tip: 0.008, kb: 0.46 } },
    rocker: { nose: 5.1, tail: 2.3, flat: 0.45, pn: 2.7, pt: 2.2 },
    foil: { apex: 0.5, nose: foilEnd(0.17, 3, 1.7), tail: foilEnd(0.24, 3, 1.25) },
    rail: { apex: [0.12, 0.23, 0.42], edge: [30, 7, 3.5], dome: 2.5 },
    bottom: { concave: 0.2, double: 0.05, vee: 0.06, veeEnd: 0.28, belly: 0 },
    tails: ['squash', 'round', 'roundpin', 'swallow', 'diamond', 'square'],
    defaultTail: 'squash',
    fins: ['thruster', 'quad', 'five', 'twin'],
    defaultFins: 'thruster',
  },
  stepup: {
    id: 'stepup',
    name: 'Step-up',
    tag: 'Bigger days',
    blurb: 'A longer, narrower shortboard for when the swell fills in. Paddles in early and holds its line.',
    ref: { length: 80, width: 18.75, thickness: 2.5 },
    range: { length: [74, 96], width: [18, 20], thickness: [2.25, 3] },
    outline: { widePoint: 1.5, n12: 10.75, t12: 12.9, nose: { angle: 34, tip: 0.008, kb: 0.5 } },
    rocker: { nose: 5.6, tail: 2.5, flat: 0.46, pn: 2.6, pt: 2.2 },
    foil: { apex: 0.52, nose: foilEnd(0.17, 3, 1.6), tail: foilEnd(0.23, 3, 1.2) },
    rail: { apex: [0.12, 0.24, 0.42], edge: [30, 7, 3.5], dome: 2.5 },
    bottom: { concave: 0.15, double: 0.04, vee: 0.1, veeEnd: 0.3, belly: 0 },
    tails: ['roundpin', 'pin', 'round', 'squash'],
    defaultTail: 'roundpin',
    fins: ['thruster', 'quad', 'five'],
    defaultFins: 'thruster',
  },
  hybrid: {
    id: 'hybrid',
    name: 'Hybrid',
    tag: 'Daily driver',
    blurb: 'Wider nose, flatter rocker. Paddles easily and keeps its speed in everyday waves.',
    ref: { length: 70, width: 19.75, thickness: 2.4375 },
    range: { length: [64, 78], width: [18.75, 21.5], thickness: [2.125, 2.875] },
    outline: { widePoint: 0.5, n12: 13.25, t12: 15.25, nose: { angle: 52, tip: 0.01, kb: 0.5 } },
    rocker: { nose: 4.5, tail: 2.05, flat: 0.45, pn: 2.7, pt: 2.2 },
    foil: { apex: 0.51, nose: foilEnd(0.18, 3, 1.6), tail: foilEnd(0.25, 3, 1.2) },
    rail: { apex: [0.13, 0.25, 0.42], edge: [30, 7, 3.5], dome: 2.65 },
    bottom: { concave: 0.2, double: 0.06, vee: 0.08, veeEnd: 0.28, belly: 0 },
    tails: ['squash', 'swallow', 'diamond', 'round', 'square'],
    defaultTail: 'squash',
    fins: ['thruster', 'quad', 'five', 'twin'],
    defaultFins: 'five',
  },
  fish: {
    id: 'fish',
    name: 'Fish',
    tag: 'Small to medium waves',
    blurb: 'Short, wide and quick. Twin keels and a deep swallow tail that makes average waves fun.',
    ref: { length: 68, width: 20.75, thickness: 2.5 },
    range: { length: [62, 76], width: [19.5, 22], thickness: [2.125, 2.875] },
    outline: { widePoint: 2.5, n12: 15.9, t12: 16.4, nose: { angle: 60, tip: 0.01, kb: 0.56 } },
    rocker: { nose: 3.9, tail: 1.65, flat: 0.44, pn: 2.7, pt: 2.1 },
    foil: { apex: 0.52, nose: foilEnd(0.2, 3, 1.5), tail: foilEnd(0.27, 3, 1.15) },
    rail: { apex: [0.16, 0.28, 0.42], edge: [26, 6, 3.5], dome: 3.15 },
    bottom: { concave: 0.12, double: 0, vee: 0.12, veeEnd: 0.32, belly: 0 },
    tails: ['fish', 'swallow'],
    defaultTail: 'fish',
    fins: ['twin', 'quad'],
    defaultFins: 'twin',
    keels: true,
  },
  midlength: {
    id: 'midlength',
    name: 'Mid-length',
    tag: 'One board for most days',
    blurb: 'Plenty of paddle power and it still turns. The step between a longboard and a shortboard.',
    ref: { length: 86, width: 21.25, thickness: 2.75 },
    range: { length: [78, 102], width: [20.5, 22.5], thickness: [2.5, 3.125] },
    outline: { widePoint: 1, n12: 16.25, t12: 14.85, nose: { angle: 90, tip: 0, kb: 0.52 } },
    rocker: { nose: 4.6, tail: 2.6, flat: 0.45, pn: 2.5, pt: 2.2 },
    foil: { apex: 0.52, nose: foilEnd(0.2, 3, 1.45), tail: foilEnd(0.23, 3, 1.2) },
    rail: { apex: [0.16, 0.3, 0.45], edge: [22, 5, 3], dome: 3.05 },
    bottom: { concave: 0.05, double: 0, vee: 0.18, veeEnd: 0.36, belly: 0.1 },
    tails: ['round', 'roundpin', 'squash', 'diamond', 'pin'],
    defaultTail: 'round',
    fins: ['twoPlusOne', 'single', 'thruster'],
    defaultFins: 'twoPlusOne',
  },
  longboard: {
    id: 'longboard',
    name: 'Longboard',
    tag: 'Glide and trim',
    blurb: 'Catches everything and makes small days feel big. Smooth, flowing surfing.',
    ref: { length: 110, width: 22.75, thickness: 3 },
    range: { length: [102, 120], width: [22, 23.75], thickness: [2.75, 3.25] },
    outline: { widePoint: 1, n12: 18, t12: 14.9, nose: { angle: 90, tip: 0, kb: 0.56 } },
    rocker: { nose: 4.6, tail: 3.1, flat: 0.46, pn: 2.4, pt: 2.2 },
    foil: { apex: 0.51, nose: foilEnd(0.2, 3.2, 1.35), tail: foilEnd(0.21, 3.2, 1.2) },
    rail: { apex: [0.2, 0.36, 0.48], edge: [14, 4, 3], dome: 3.3 },
    bottom: { concave: 0, double: 0, vee: 0.24, veeEnd: 0.38, belly: 0.2 },
    tails: ['square', 'squash', 'roundpin', 'diamond', 'pin'],
    defaultTail: 'square',
    fins: ['single', 'twoPlusOne'],
    defaultFins: 'single',
    tailTweaks: { square: { block: 0.31 }, squash: { block: 0.3 }, diamond: { block: 0.3 } },
  },
};

export const MODEL_ORDER = ['shortboard', 'hybrid', 'fish', 'stepup', 'midlength', 'longboard'];

export const STEPS = { length: 1, width: 0.125, thickness: 0.0625 };

/** The tail definition for a model, with that model's own adjustments applied. */
export function tailFor(model, tailId) {
  return { ...TAILS[tailId], ...(model.tailTweaks?.[tailId] || {}) };
}
