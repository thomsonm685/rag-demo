/**
 * The spatial plan.
 *
 * One continuous space, travelled front to back. Nothing here is a slide: each
 * beat is a point in the world, an object that means something, and a few
 * groups of type standing near it.
 *
 * Distances are template units (one unit = `worldScale` CSS pixels). `at` is
 * the beat's anchor; group and marker offsets are relative to it.
 *
 *   device    which object the beat is made of (see devices.js)
 *   groups    columns of type standing in the world — no card, no frame
 *   view      the camera: which side it comes from, how far back, and the
 *             control point its travel bows through
 *   fogFar    how far you can see from here; this is how the corpus resolves
 *             from a fogged interior into its full extent
 *   dim       0 full light, 1 almost nothing — the quiet beats sit near 1
 *   caption   one line describing the object, printed beside the schematic
 */

/** The corpus. Every field beat reads the same volume from different places. */
export const FIELD = {
  centre: [0, 0, -220],
  half: [46, 26, 110],
  shards: 246,
};

/** The roadmap corridor. Twelve stations; two beats travel down it. */
export const CORRIDOR = {
  start: [0, 0, -700],
  length: 108,
  stations: 12,
};

/* Items sit on the corridor's axis, one behind the next, stepping down as the
   corridor runs away. Spreading them left and right instead reads well in plan
   but collapses on screen: perspective pulls everything toward the vanishing
   point, and by the fourth station the labels are sitting on each other. */
export const STATION_DROP = 3.4;
export const STATION_SPREAD = 0.24;
export const STATION_STEP = 4.4;

/* The drop between stations widens as the corridor recedes. A constant drop
   looks right in plan and fails on screen: perspective divides it by a depth
   that keeps growing, so the last pair always ends up touching. */
export const stationY = (i) => 6 - (STATION_DROP * i + STATION_SPREAD * i * (i - 1));
const station = (i) => [0, stationY(i), -6 - i * STATION_STEP];

export const staging = {
  /* ------------------------------------------------------------- opening */

  who: {
    device: 'void',
    at: [0, 0, 60],
    groups: [
      { at: [0, 3, 0], width: 9.5, slots: ['head:huge'], anchor: 'top' },
      { at: [0, -2.2, 2.5], width: 11.5, slots: ['lede'], anchor: 'top' },
      { at: [0, -5.2, 2.5], width: 11.5, slots: ['meta'], anchor: 'top' },
    ],
    rule: { y: -8.4, span: 8.5 },
    view: { from: [0.04, 0.05, 1], pull: 1.02 },
    fogFar: 340,
    dim: 0.3,
    idle: 0.7,
    caption:
      'The deck opens in empty space. The corpus is a faint cluster far ahead, the way the talk is pointed at it.',
  },

  agenda: {
    device: 'ladder',
    at: [0, 0, 8],
    /* A rung beside each waypoint, stepping away from the camera. */
    rungs: [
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
    view: { from: [0.22, 0.05, 1], pull: 1 },
    fogFar: 230,
    dim: 0.22,
    idle: 0.8,
    caption:
      'Five rungs receding into the space ahead — the route the next half hour takes, laid out as the path itself.',
  },

  /* ---------------------------------------------------------- the corpus */

  problem: {
    device: 'field',
    mode: 'serial',
    at: [-14, 1, -118],
    groups: [
      { at: [0, 5.2, 0], width: 7.5, slots: ['head'], anchor: 'top' },
      { at: [0, 2.2, 0], width: 7, slots: ['bullets'], anchor: 'top' },
    ],
    view: { from: [-0.52, 0.06, 1], pull: 1.04, bias: 0.3 },
    fogFar: 150,
    dim: 0.12,
    idle: 1,
    caption:
      'Inside the corpus, read one document at a time: a single lit shard crawling through the mass, a short trail behind it, everything else dark.',
  },

  solution: {
    device: 'field',
    mode: 'parallel',
    at: [0, 0, -186],
    groups: [
      { at: [-12.5, 7.4, 12], width: 19, slots: ['head'], anchor: 'bottom' },
      { at: [-12.5, 5.6, 12], width: 19, slots: ['column:0'], anchor: 'top' },
      { at: [13.5, 2.6, -6], width: 19, slots: ['column:1'], anchor: 'top' },
    ],
    view: { from: [0.02, 0.09, 1], pull: 1.1, bias: 0.12 },
    fogFar: 290,
    dim: 0.08,
    idle: 1,
    caption:
      'The same field, lit all at once. Retrieval reaches every shard in the volume simultaneously instead of walking it.',
  },

  receipts: {
    device: 'threads',
    at: [0, -1, -286],
    threads: 6,
    groups: [
      { at: [0, 7.6, 24], width: 16, slots: ['head'], anchor: 'bottom' },
      { at: [0, 6, 24], width: 15, slots: ['lede'], anchor: 'top' },
      /* 2x2, not a single row. Figures this long overrun their boxes at laptop
         width and collide — 107,678 ran straight into 2015-2026. */
      { at: [-8.8, -1.6, 20], width: 14, slots: ['stat:0'], anchor: 'top' },
      { at: [8.8, -1.6, 20], width: 14, slots: ['stat:1'], anchor: 'top' },
      { at: [-8.8, -7.4, 20], width: 14, slots: ['stat:2'], anchor: 'top' },
      /* Wide enough that 2015-2026 stays on one line; wrapping it pushed its
         own label down into the footnote. */
      { at: [8.8, -7.4, 20], width: 14, slots: ['stat:3'], anchor: 'top' },
      { at: [0, -14.4, 20], width: 15, slots: ['footnote'], anchor: 'top' },
    ],
    view: { from: [0.16, 0.04, 1], pull: 1.06, bias: 0.2 },
    fogFar: 240,
    dim: 0.06,
    idle: 2.1,
    caption:
      'A claim in the foreground with threads running back to the exact shards it came from. The cited shards surface out of the field and number themselves.',
  },

  success: {
    device: 'field',
    mode: 'overview',
    at: [0, 58, -262],
    groups: [
      { at: [0, 11.6, 14], width: 20, slots: ['head'], anchor: 'bottom' },
      { at: [-13.5, 5.6, 10], width: 20, slots: ['bullet:0'], anchor: 'top' },
      { at: [13.5, 5.6, 10], width: 20, slots: ['bullet:1'], anchor: 'top' },
      { at: [-13.5, -2.4, 2], width: 20, slots: ['bullet:2'], anchor: 'top' },
      { at: [13.5, -2.4, 2], width: 20, slots: ['bullet:3'], anchor: 'top' },
    ],
    /* One beam per outcome, rising out of the corpus under its own line. */
    beams: [
      [-13.5, -34, 10],
      [13.5, -34, 10],
      [-13.5, -40, 2],
      [13.5, -40, 2],
    ],
    view: { from: [0.06, 0.26, 1], pull: 1.06, bias: 0.3 },
    via: [26, 62, -196],
    fogFar: 420,
    dim: 0.1,
    idle: 1,
    caption:
      'The camera climbs clear of the corpus and it resolves into its full extent. Four beams rise from the field, one per outcome.',
  },

  /* ------------------------------------------------------------- the hush */

  'questions-1': {
    device: 'void',
    at: [0, 8, -424],
    groups: [
      { at: [0, 2, 0], width: 5, slots: ['head:large'], anchor: 'top' },
      { at: [0, -0.2, 0], width: 6, slots: ['lede'], anchor: 'top' },
    ],
    rule: { y: -5.2, span: 7 },
    view: { from: [0, 0.02, 1], pull: 1 },
    via: [0, 36, -350],
    fogFar: 150,
    dim: 0.62,
    idle: 0.4,
    caption: 'A deliberate gap in the space. Nothing to look at while the room talks.',
  },

  build: {
    device: 'void',
    at: [0, 0, -492],
    quiet: true,
    rule: { y: -7.4, span: 7.5 },
    groups: [
      { at: [0, 2.6, 0], width: 8.5, slots: ['head'], anchor: 'top' },
      { at: [0, -1.2, 0], width: 9.5, slots: ['lede', 'steps', 'footnote'], anchor: 'top' },
    ],
    view: { from: [0, 0, 1], pull: 1 },
    fogFar: 90,
    dim: 0.9,
    idle: 0,
    caption: 'Quiet. The world dims almost to nothing while the speaker screen-shares.',
  },

  demo: {
    device: 'void',
    at: [0, 0, -548],
    quiet: true,
    rule: { y: -7, span: 7.5 },
    groups: [
      { at: [0, 2.4, 0], width: 8.5, slots: ['head'], anchor: 'top' },
      { at: [0, -1.2, 0], width: 9.5, slots: ['lede', 'steps'], anchor: 'top' },
    ],
    view: { from: [0, 0, 1], pull: 1 },
    fogFar: 90,
    dim: 0.92,
    idle: 0,
    caption: 'Quiet. The product is running on screen; the deck stays out of the way.',
  },

  reference: {
    device: 'void',
    at: [0, 0, -604],
    quiet: true,
    rule: { y: -7, span: 7.5 },
    groups: [
      { at: [0, 2.4, 0], width: 8.5, slots: ['head'], anchor: 'top' },
      { at: [0, -1.2, 0], width: 9.5, slots: ['lede', 'steps'], anchor: 'top' },
    ],
    view: { from: [0, 0, 1], pull: 1 },
    fogFar: 90,
    dim: 0.92,
    idle: 0,
    caption: 'Quiet. Generated API reference and flowchart on screen.',
  },

  /* ---------------------------------------------------------- the corridor */

  'roadmap-1': {
    device: 'corridor',
    at: CORRIDOR.start,
    groups: [
      { at: [0, 11, 8], width: 17, slots: ['head'], anchor: 'bottom' },
      ...[0, 1, 2, 3, 4, 5].map((i) => ({
        at: station(i),
        width: 30,
        slots: [`item:${i}`],
        anchor: 'center',
      })),
      { at: [-19, -7.5, 11], width: 19, slots: ['callout'], anchor: 'top' },
    ],
    view: { from: [0.02, 0.1, 1], pull: 1.02, bias: 0.3 },
    fogFar: 150,
    dim: 0.12,
    idle: 0.9,
    caption:
      'A corridor running away into the distance with the twelve roadmap items placed along it. The near six are legible; the rest recede.',
  },

  'roadmap-2': {
    device: 'none',
    schematic: 'corridor',
    at: CORRIDOR.start,
    groups: [
      { at: [-24, -16, -24], width: 19, slots: ['head'], anchor: 'bottom' },
      ...[0, 1, 2, 3, 4, 5].map((i) => ({
        at: station(i + 6),
        width: 30,
        slots: [`item:${i}`],
        anchor: 'center',
      })),
    ],
    view: { from: [0.02, 0.1, 1], pull: 1.02, bias: 0.3 },
    fogFar: 150,
    dim: 0.12,
    idle: 0.9,
    caption: 'The same corridor, further down it. The camera travels; nothing is replaced.',
  },

  'open-floor': {
    device: 'overlook',
    at: [0, 34, -902],
    groups: [
      { at: [0, 2.6, 0], width: 6.5, slots: ['head:large'], anchor: 'top' },
      { at: [0, -1.6, 0], width: 8, slots: ['lede'], anchor: 'top' },
    ],
    view: { from: [0.06, 0.16, 1], pull: 1.04 },
    via: [0, 78, -860],
    fogFar: 260,
    dim: 0.4,
    idle: 0.6,
    caption:
      'The camera pulls back and up at the end of the corridor, with the route behind it and the reference annex ahead.',
  },

  /* ------------------------------------------------------- reference annex */

  'ref-processes': {
    device: 'volumes',
    mode: 'processes',
    at: [0, 0, -1014],
    groups: [
      { at: [0, 8.8, 14], width: 16, slots: ['head'], anchor: 'bottom' },
      { at: [-13, 6.8, 10], width: 12.5, slots: ['card:0'], anchor: 'top' },
      { at: [0, 6.8, 10], width: 12.5, slots: ['card:1'], anchor: 'top' },
      { at: [13, 6.8, 10], width: 12.5, slots: ['card:2'], anchor: 'top' },
    ],
    view: { from: [0.06, 0.08, 1], pull: 1.06, bias: 0.22 },
    fogFar: 170,
    dim: 0.28,
    idle: 0.9,
    caption:
      'Three volumes standing apart in space: agent, API, interface. The API box is the hollow one, facing outward, and the link to the agent carries a signature.',
  },

  'ref-trust': {
    device: 'edge',
    at: [0, 0, -1108],
    groups: [
      { at: [-10, 5.6, 12], width: 7, slots: ['head'], anchor: 'bottom' },
      { at: [-10, 4, 12], width: 7, slots: ['bullets', 'footnote'], anchor: 'top' },
    ],
    view: { from: [-0.26, 0.08, 1], pull: 1.06, bias: 0.28 },
    fogFar: 150,
    dim: 0.3,
    idle: 1,
    caption:
      'The trust boundary drawn as a real edge. A signed packet crosses it, then expires in place; the exposed side is visibly empty.',
  },

  'ref-stores': {
    device: 'volumes',
    mode: 'stores',
    at: [0, 0, -1202],
    groups: [
      { at: [0, 8.4, 14], width: 16, slots: ['head'], anchor: 'bottom' },
      { at: [-13, 6.4, 10], width: 12.5, slots: ['card:0'], anchor: 'top' },
      { at: [0, 6.4, 10], width: 12.5, slots: ['card:1'], anchor: 'top' },
      { at: [13, 6.4, 10], width: 12.5, slots: ['card:2'], anchor: 'top' },
      { at: [0, -7.4, 10], width: 20, slots: ['callout'], anchor: 'top' },
    ],
    view: { from: [0.04, 0.1, 1], pull: 1.06, bias: 0.22 },
    fogFar: 170,
    dim: 0.28,
    idle: 0.9,
    caption: 'Three stores with one thread passing straight through all of them — the shared id.',
  },

  'ref-models': {
    device: 'swap',
    at: [0, 0, -1296],
    groups: [
      { at: [-12, 7, 12], width: 17.5, slots: ['head'], anchor: 'bottom' },
      { at: [-12, 5.2, 12], width: 17.5, slots: ['column:0'], anchor: 'top' },
      { at: [12.5, 1.6, 4], width: 17.5, slots: ['column:1'], anchor: 'top' },
    ],
    view: { from: [0.04, 0.1, 1], pull: 1.08, bias: 0.2 },
    fogFar: 170,
    dim: 0.3,
    idle: 1,
    caption:
      'A head that swaps above a base that does not move: the chat model lifts out and a replacement drops in, while the embedding store stays put.',
  },

  'ref-controls': {
    device: 'shells',
    at: [0, 0, -1396],
    groups: [
      { at: [-12.5, 7.4, 14], width: 18, slots: ['head'], anchor: 'bottom' },
      { at: [-12.5, 5.6, 14], width: 18, slots: ['lede'], anchor: 'top' },
      { at: [-12.5, 0.6, 14], width: 19, slots: ['chart'], anchor: 'top' },
      { at: [0, -9.4, 6], width: 22, slots: ['callout'], anchor: 'top' },
    ],
    view: { from: [0.18, 0.08, 1], pull: 1.06, bias: 0.24 },
    fogFar: 170,
    dim: 0.28,
    idle: 1,
    caption:
      'Three nested shells expanding from one point — one search, two, six. The dial sets how far the wave goes.',
  },

  'ref-answering': {
    device: 'stream',
    at: [0, 0, -1496],
    groups: [
      { at: [-12, 7, 12], width: 17.5, slots: ['head'], anchor: 'bottom' },
      { at: [-12, 5.2, 12], width: 17.5, slots: ['column:0'], anchor: 'top' },
      { at: [12.5, 2, 4], width: 17.5, slots: ['column:1'], anchor: 'top' },
    ],
    view: { from: [0.04, 0.08, 1], pull: 1.08, bias: 0.2 },
    fogFar: 170,
    dim: 0.3,
    idle: 1,
    caption:
      'Answer tokens emitting along a line as they stream, with a queued report building away from it in the background.',
  },

  'ref-gap': {
    device: 'gauge',
    at: [0, 0, -1596],
    groups: [
      { at: [-12, 7, 12], width: 17.5, slots: ['head'], anchor: 'bottom' },
      { at: [-12, 5.2, 12], width: 17.5, slots: ['column:0'], anchor: 'top' },
      { at: [12.5, 2, 4], width: 17.5, slots: ['column:1'], anchor: 'top' },
    ],
    view: { from: [0.04, 0.08, 1], pull: 1.08, bias: 0.2 },
    fogFar: 170,
    dim: 0.3,
    idle: 1,
    caption:
      'What is built, standing solid, beside a scale with no marks on it and one band lit between 0.46 and 0.52 — the part that is not measured yet.',
  },
};

export function stagingFor(slide) {
  return staging[slide.id] ?? { device: 'void', at: [0, 0, 0], groups: [{ at: [0, 0, 0] }] };
}

export default staging;
