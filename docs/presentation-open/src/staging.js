/**
 * The spatial plan.
 *
 * One floor under one sky, and twenty places standing on it. The deck is a
 * traverse: the camera moves sideways across the plain from place to place,
 * roughly along +X, and never tunnels forward into anything. Between any two
 * beats there is a measurable stretch of empty ground, and you can see it.
 *
 * Nothing here is a slide. Each beat is a point on the floor, an object
 * standing at that point, and a few columns of type belonging to that object.
 *
 * Distances are template units (one unit = `worldScale` CSS pixels).
 *
 *   at        the beat's anchor: [x, lift, z]. The floor is y = 0 everywhere,
 *             so `lift` is both the height the type is carried at and the
 *             distance from the anchor down to the ground. Devices build
 *             upward from `-lift`.
 *   device    which object stands here (see devices.js)
 *   groups    columns of type standing in the world — no card, no frame.
 *             Offsets are read in the *beat's own view frame*: +x right, +y up,
 *             +z toward the camera. That is what lets a beat be approached from
 *             any azimuth without its composition shearing.
 *   view      the camera: which side it comes from, how far back, and how far
 *             the aim drifts off the type toward the object
 *   fogFar    how far you can see from here. On an open plain this is the main
 *             expressive control: it sets where the floor dissolves into the
 *             horizon, and therefore how big the place feels.
 *   dim       0 full light, 1 almost nothing — the quiet beats sit near 1
 *   caption   one line describing the object, printed beside the schematic
 */

/**
 * The corpus, as a long bank of filings standing on the floor rather than a
 * cloud you fly through. Three beats are stationed along it, so it is the one
 * thing in the deck you travel *beside* instead of arriving at.
 */
export const RIDGE = {
  from: 212,
  to: 604,
  z: -38,
  halfDepth: 21,
  height: 19,
  shards: 246,
};

/** The roadmap line: twelve posts set out across open ground, 24 units apart. */
export const MILESTONES = {
  count: 12,
  x: (i) => 1476 + i * 24,
  z: (i) => -58 - i * 4,
  /* Tall enough to read as a marker from sixty units back, not as a tick. */
  height: 11,
};

export const staging = {
  /* ------------------------------------------------------------- opening */

  who: {
    device: 'monument',
    at: [0, 11, 0],
    groups: [
      { at: [-7, 3, 0], width: 9.5, slots: ['head:huge'], anchor: 'top' },
      { at: [-7, -2.2, 2.5], width: 11.5, slots: ['lede'], anchor: 'top' },
      { at: [-7, -5.2, 2.5], width: 11.5, slots: ['meta'], anchor: 'top' },
    ],
    view: { from: [0.18, 0.13, 1], pull: 1.02, bias: 0.16 },
    fogFar: 560,
    dim: 0.1,
    idle: 0.7,
    caption:
      'The deck opens on open ground: one slab standing alone, and the corpus as a faint bank a long way off to the right.',
  },

  agenda: {
    device: 'markers',
    at: [132, 12, -16],
    /* A post beside each waypoint, stepping away across the floor. */
    posts: [
      [-8.4, 3, 0],
      [-9, 1, -1.2],
      [-9.6, -1, -2.4],
      [-10.2, -3, -3.6],
      [-10.8, -5, -4.8],
    ],
    groups: [
      { at: [-7.4, 4.4, 5], width: 13, slots: ['head'], anchor: 'bottom' },
      { at: [2.6, 3, 0], width: 14, slots: ['bullet:0'], anchor: 'center' },
      { at: [2, 1, -1.2], width: 14, slots: ['bullet:1'], anchor: 'center' },
      { at: [1.4, -1, -2.4], width: 14, slots: ['bullet:2'], anchor: 'center' },
      { at: [0.8, -3, -3.6], width: 14, slots: ['bullet:3'], anchor: 'center' },
      { at: [0.2, -5, -4.8], width: 14, slots: ['bullet:4'], anchor: 'center' },
      { at: [-7.4, -6.4, -1], width: 15, slots: ['callout'], anchor: 'top' },
    ],
    view: { from: [0.24, 0.13, 1], pull: 1, bias: 0.1 },
    fogFar: 460,
    dim: 0.08,
    idle: 0.8,
    caption:
      'Five posts set out across the floor, stepping away from you — the route the next half hour takes, surveyed on the ground.',
  },

  /* ---------------------------------------------------------- the corpus */

  problem: {
    device: 'ridge',
    mode: 'serial',
    at: [268, 9, 16],
    groups: [
      { at: [-7, 5.2, 2], width: 8.2, slots: ['head'], anchor: 'top' },
      { at: [-7, 2.2, 2], width: 7.8, slots: ['bullets'], anchor: 'top' },
    ],
    view: { from: [0.12, 0.13, 1], pull: 1.28, bias: 0.06 },
    fogFar: 260,
    dim: 0.06,
    idle: 1,
    caption:
      'Standing at the near end of the bank of filings. One lit shard crawls along it, a short trail behind it, everything else dark — a person reading, one document at a time.',
  },

  solution: {
    device: 'ridge',
    mode: 'parallel',
    at: [402, 13, 12],
    groups: [
      { at: [-12.5, 7.4, 12], width: 19, slots: ['head'], anchor: 'bottom' },
      { at: [-12.5, 5.6, 12], width: 19, slots: ['column:0'], anchor: 'top' },
      { at: [13.5, 5.6, 9], width: 19, slots: ['column:1'], anchor: 'top' },
    ],
    view: { from: [0.04, 0.13, 1], pull: 1.1, bias: 0.12 },
    fogFar: 520,
    dim: 0.08,
    idle: 1,
    caption:
      'Halfway along the bank, pulled back far enough to see its whole length lighting at once. Retrieval reaches every shard simultaneously instead of walking it.',
  },

  receipts: {
    device: 'threads',
    at: [552, 18, 8],
    threads: 6,
    groups: [
      { at: [0, 7.6, 24], width: 16, slots: ['head'], anchor: 'bottom' },
      { at: [0, 6, 24], width: 17, slots: ['lede'], anchor: 'top' },
      /* 2x2, not a single row. Figures this long overrun their boxes at laptop
         width and collide — 107,678 ran straight into 2015-2026. */
      { at: [-9.4, -1.6, 20], width: 15.6, slots: ['stat:0'], anchor: 'top' },
      { at: [9.4, -1.6, 20], width: 15.6, slots: ['stat:1'], anchor: 'top' },
      { at: [-9.4, -7.4, 20], width: 15.6, slots: ['stat:2'], anchor: 'top' },
      /* Wide enough that 2015-2026 stays on one line. Wrapping it pushes its
         own label down into the footnote, and at 14 units it wraps. */
      { at: [9.4, -7.4, 20], width: 15.6, slots: ['stat:3'], anchor: 'top' },
      { at: [0, -14.6, 20], width: 16, slots: ['footnote'], anchor: 'top' },
    ],
    view: { from: [0.22, 0.13, 1], pull: 1.06, bias: 0.18 },
    fogFar: 440,
    dim: 0.06,
    idle: 2.1,
    caption:
      'At the far end of the bank. A claim lies on the floor in front of the words with threads running back across open ground to the exact shards it came from; those shards lift clear of the bank and number themselves.',
  },

  success: {
    device: 'beacons',
    at: [700, 9, -24],
    /* One column of light per outcome, standing well behind the words. */
    beacons: [-24, -8.5, 8.5, 24],
    groups: [
      { at: [0, 11.6, 14], width: 20, slots: ['head'], anchor: 'bottom' },
      { at: [-13.5, 5.6, 10], width: 20, slots: ['bullet:0'], anchor: 'top' },
      { at: [13.5, 5.6, 10], width: 20, slots: ['bullet:1'], anchor: 'top' },
      { at: [-13.5, -2.4, 10], width: 20, slots: ['bullet:2'], anchor: 'top' },
      { at: [13.5, -2.4, 10], width: 20, slots: ['bullet:3'], anchor: 'top' },
    ],
    view: { from: [0.06, 0.13, 1], pull: 1.06, bias: 0.22 },
    fogFar: 600,
    dim: 0.1,
    idle: 1,
    caption:
      'Four columns of light standing on the plain behind the words, one per outcome, with nothing else anywhere near them.',
  },

  /* ------------------------------------------------------------- the hush */

  'questions-1': {
    device: 'clearing',
    at: [912, 8, 4],
    groups: [
      { at: [0, 2, 0], width: 5, slots: ['head:large'], anchor: 'top' },
      { at: [0, 0.7, 0], width: 6, slots: ['lede'], anchor: 'top' },
    ],
    view: { from: [0, 0.13, 1], pull: 1 },
    via: [880, 46, 120],
    fogFar: 640,
    dim: 0.4,
    idle: 0.4,
    caption: 'A deliberately empty stretch of floor. Nothing to look at while the room talks.',
  },

  build: {
    device: 'clearing',
    at: [1040, 10, 0],
    quiet: true,
    groups: [
      { at: [0, 2.6, 0], width: 8.5, slots: ['head'], anchor: 'top' },
      { at: [0, 0.9, 0], width: 9.5, slots: ['lede', 'steps', 'footnote'], anchor: 'top' },
    ],
    view: { from: [0, 0, 1], pull: 1 },
    fogFar: 100,
    dim: 0.9,
    idle: 0,
    caption: 'Quiet. The floor and the horizon go out with the lights while the speaker shares.',
  },

  demo: {
    device: 'clearing',
    at: [1160, 10, 0],
    quiet: true,
    groups: [
      { at: [0, 2.4, 0], width: 8.5, slots: ['head'], anchor: 'top' },
      { at: [0, 0.7, 0], width: 9.5, slots: ['lede', 'steps'], anchor: 'top' },
    ],
    view: { from: [0, 0, 1], pull: 1.42 },
    fogFar: 100,
    dim: 0.92,
    idle: 0,
    caption: 'Quiet. The product is running on screen; the deck stays out of the way.',
  },

  reference: {
    device: 'clearing',
    at: [1280, 10, 0],
    quiet: true,
    groups: [
      { at: [0, 2.4, 0], width: 8.5, slots: ['head'], anchor: 'top' },
      { at: [0, 0.7, 0], width: 9.5, slots: ['lede', 'steps'], anchor: 'top' },
    ],
    view: { from: [0, 0, 1], pull: 1.42 },
    fogFar: 100,
    dim: 0.92,
    idle: 0,
    caption: 'Quiet. Generated API reference and flowchart on screen.',
  },

  /* ---------------------------------------------------------- the roadmap */

  'roadmap-1': {
    device: 'posts',
    first: 0,
    at: [1460, 26, -14],
    groups: [
      { at: [-13, 16, 6], width: 17, slots: ['head'], anchor: 'bottom' },
      ...[0, 1, 2, 3, 4, 5].map((i) => ({
        at: [-13, 12 - i * 4.4, 6],
        width: 24,
        slots: [`item:${i}`],
        anchor: 'top',
      })),
      /* Beside the list, not under it. Under it, this five-line callout adds
         six units to the bottom of the beat's box, the camera pulls back to
         fit them, and every item on the list loses a fifth of its size. */
      { at: [15, -5, 4], width: 19, slots: ['callout'], anchor: 'top' },
    ],
    view: { from: [0.08, 0.13, 1], pull: 1.02, bias: 0.1 },
    fogFar: 560,
    dim: 0.12,
    idle: 0.9,
    caption:
      'Twelve posts set out across the plain, numbered, running away to the right. You are standing at the first of them; the rest are visibly further off.',
  },

  'roadmap-2': {
    device: 'posts',
    first: 6,
    schematic: 'posts',
    at: [1604, 14, -14],
    groups: [
      { at: [-13, 16, 6], width: 17, slots: ['head'], anchor: 'bottom' },
      ...[0, 1, 2, 3, 4, 5].map((i) => ({
        at: [-13, 12 - i * 4.4, 6],
        width: 24,
        slots: [`item:${i}`],
        anchor: 'top',
      })),
    ],
    view: { from: [0.08, 0.13, 1], pull: 1.02, bias: 0.1 },
    fogFar: 560,
    dim: 0.12,
    idle: 0.9,
    caption:
      'The same twelve posts, walked a hundred and forty units further along. The camera travels; nothing is replaced.',
  },

  'open-floor': {
    device: 'overlook',
    at: [1872, 30, 96],
    groups: [
      { at: [0, 2.6, 0], width: 6.5, slots: ['head:large'], anchor: 'top' },
      { at: [0, 0.2, 0], width: 8, slots: ['lede'], anchor: 'top' },
    ],
    view: { from: [0.06, 0.34, 1], pull: 1.3 },
    via: [1800, 110, 220],
    fogFar: 760,
    dim: 0.2,
    idle: 0.6,
    caption:
      'The camera lifts well clear of the floor. The whole route is behind you as a line of marks on the ground, and the reference annex is ahead.',
  },

  /* ------------------------------------------------------- reference annex */

  'ref-processes': {
    device: 'volumes',
    mode: 'processes',
    at: [2084, 7, -16],
    groups: [
      { at: [0, 8.8, 14], width: 16, slots: ['head'], anchor: 'bottom' },
      { at: [-13, 6.8, 10], width: 12.5, slots: ['card:0'], anchor: 'top' },
      { at: [0, 6.8, 10], width: 12.5, slots: ['card:1'], anchor: 'top' },
      { at: [13, 6.8, 10], width: 12.5, slots: ['card:2'], anchor: 'top' },
    ],
    view: { from: [0.06, 0.13, 1], pull: 1.06, bias: 0.22 },
    fogFar: 300,
    dim: 0.14,
    idle: 0.9,
    caption:
      'Three volumes standing apart on the floor: agent, API, interface. The API box is the hollow one, facing outward, and the link to the agent carries a signature.',
  },

  'ref-trust': {
    device: 'edge',
    at: [2216, 2, 10],
    groups: [
      { at: [-6.5, 5.6, 12], width: 8, slots: ['head'], anchor: 'bottom' },
      { at: [-6.5, 4, 12], width: 7.6, slots: ['bullets', 'footnote'], anchor: 'top' },
    ],
    view: { from: [-0.24, 0.13, 1], pull: 1.14, bias: 0.07 },
    fogFar: 280,
    dim: 0.16,
    idle: 1,
    caption:
      'The trust boundary drawn as a wall standing on open ground. A signed packet crosses it, then expires in place; the exposed side is visibly empty.',
  },

  'ref-stores': {
    device: 'volumes',
    mode: 'stores',
    at: [2348, 13, -14],
    groups: [
      { at: [0, 8.4, 14], width: 16, slots: ['head'], anchor: 'bottom' },
      { at: [-13, 6.4, 10], width: 12.5, slots: ['card:0'], anchor: 'top' },
      { at: [0, 6.4, 10], width: 12.5, slots: ['card:1'], anchor: 'top' },
      { at: [13, 6.4, 10], width: 12.5, slots: ['card:2'], anchor: 'top' },
      { at: [0, -7.4, 10], width: 20, slots: ['callout'], anchor: 'top' },
    ],
    view: { from: [0.04, 0.13, 1], pull: 1.06, bias: 0.2 },
    fogFar: 300,
    dim: 0.14,
    idle: 0.9,
    caption:
      'Three stores standing on the floor with one thread passing straight through all of them — the shared id.',
  },

  'ref-models': {
    device: 'swap',
    at: [2480, 9, 8],
    groups: [
      { at: [-12, 7, 12], width: 17.5, slots: ['head'], anchor: 'bottom' },
      { at: [-12, 5.2, 12], width: 17.5, slots: ['column:0'], anchor: 'top' },
      { at: [12.5, 5.2, 10], width: 17.5, slots: ['column:1'], anchor: 'top' },
    ],
    view: { from: [0.04, 0.13, 1], pull: 1.08, bias: 0.2 },
    fogFar: 300,
    dim: 0.16,
    idle: 1,
    caption:
      'A head that swaps above a base resting on the ground: the chat model lifts out and a replacement drops in, while the embedding store stays put.',
  },

  'ref-controls': {
    device: 'shells',
    at: [2612, 17, -16],
    groups: [
      { at: [-12.5, 7.4, 14], width: 18, slots: ['head'], anchor: 'bottom' },
      { at: [-12.5, 5.6, 14], width: 18, slots: ['lede'], anchor: 'top' },
      { at: [-12.5, -0.8, 14], width: 23, slots: ['chart'], anchor: 'top' },
      { at: [14, 5.6, 8], width: 15, slots: ['callout'], anchor: 'top' },
    ],
    view: { from: [0.2, 0.13, 1], pull: 1.06, bias: 0.22 },
    fogFar: 300,
    dim: 0.14,
    idle: 1,
    caption:
      'Three shells expanding from one point on the floor — one search, two, six. The dial sets how far the wave travels.',
  },

  'ref-answering': {
    device: 'stream',
    at: [2744, 14, 8],
    groups: [
      { at: [-12, 7, 12], width: 17.5, slots: ['head'], anchor: 'bottom' },
      { at: [-12, 5.2, 12], width: 17.5, slots: ['column:0'], anchor: 'top' },
      { at: [12.5, 5.2, 10], width: 17.5, slots: ['column:1'], anchor: 'top' },
    ],
    view: { from: [0.04, 0.13, 1], pull: 1.08, bias: 0.2 },
    fogFar: 300,
    dim: 0.16,
    idle: 1,
    caption:
      'Answer tokens emitting along a line above the floor as they stream, with a queued report stacking up on the ground behind it.',
  },

  'ref-gap': {
    device: 'gauge',
    at: [2876, 16, -12],
    groups: [
      { at: [-12, 7, 12], width: 17.5, slots: ['head'], anchor: 'bottom' },
      { at: [-12, 5.2, 12], width: 17.5, slots: ['column:0'], anchor: 'top' },
      { at: [12.5, 5.2, 10], width: 17.5, slots: ['column:1'], anchor: 'top' },
    ],
    view: { from: [0.04, 0.13, 1], pull: 1.08, bias: 0.2 },
    fogFar: 300,
    dim: 0.16,
    idle: 1,
    caption:
      'What is built, standing solid on the ground, beside a scale with no marks on it and one band lit between 0.46 and 0.52 — the part that is not measured yet.',
  },
};

export function stagingFor(slide) {
  return staging[slide.id] ?? { device: 'clearing', at: [0, 8, 0], groups: [{ at: [0, 0, 0] }] };
}

export default staging;
