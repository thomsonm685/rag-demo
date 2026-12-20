/**
 * Flat schematics of the spatial objects.
 *
 * The printed document cannot cross the plain, so each beat's object is
 * redrawn here as a small line diagram and captioned in one sentence. Pure SVG,
 * so it stays vector in the PDF and legible in grayscale. A page therefore
 * always carries the beat's idea even when the beat's idea was a shape.
 */

import { stagingFor } from './staging.js';

const W = 320;
const H = 140;
/* The floor, in drawing coordinates. Every object in this cut stands on it. */
const GROUND = 118;

function svg(children, label) {
  return (
    `<svg class="schematic" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}" ` +
    `preserveAspectRatio="xMinYMid meet">${children}</svg>`
  );
}

const rect = (x, y, w, h, cls = 'sch-line') =>
  `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" />`;
const line = (x1, y1, x2, y2, cls = 'sch-line') =>
  `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`;
const circle = (cx, cy, r, cls = 'sch-line') =>
  `<circle class="${cls}" cx="${cx}" cy="${cy}" r="${r}" />`;
const text = (x, y, value, cls = 'sch-text') =>
  `<text class="${cls}" x="${x}" y="${y}">${value}</text>`;

/** A pseudo-random but stable scatter, so the printed field matches run to run. */
function scatter(count, seed = 7) {
  const points = [];
  let s = seed;
  for (let i = 0; i < count; i += 1) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const x = 12 + (s / 2147483648) * (W - 24);
    s = (s * 1103515245 + 12345) % 2147483648;
    const y = 14 + (s / 2147483648) * (H - 28);
    points.push([x, y]);
  }
  return points;
}

const devices = {
  /* Every drawing in this cut sits on the same ground line, because every
     object in this cut stands on the same floor. The line is the deck's one
     structural constant, so it is the one mark the page keeps. */
  clearing: (stage) =>
    svg(
      `${line(14, GROUND, 306, GROUND, 'sch-faint')}` +
        (stage.quiet ? '' : `${rect(150, GROUND - 3, 20, 3, 'sch-fill')}`),
      stage.quiet ? 'An unlit stretch of open floor' : 'A marked but empty place on open ground',
    ),

  monument: () =>
    svg(
      `${line(14, GROUND, 306, GROUND, 'sch-faint')}` +
        `${rect(188, 28, 26, GROUND - 28, 'sch-line')}` +
        `${rect(190, 30, 4, GROUND - 32, 'sch-fill')}` +
        `${text(30, 70, 'open ground')}`,
      'A single slab standing alone on open ground',
    ),

  markers: () => {
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    for (let i = 0; i < 5; i += 1) {
      const x = 40 + i * 42;
      const h = 58 - i * 9;
      out += line(x, GROUND, x, GROUND - h, i === 0 ? 'sch-fill' : 'sch-line');
      out += line(x, GROUND - h, x + 20 - i * 2, GROUND - h, 'sch-fill');
      out += text(x - 6, GROUND + 12, `0${i + 1}`);
    }
    return svg(out, 'Five posts set out across the floor, stepping away');
  },

  ridge: (stage) => {
    const serial = stage.mode === 'serial';
    const points = scatter(96);
    const lit = serial ? [44] : [5, 18, 33, 47, 61, 72, 80, 86];
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    out += points
      .map(([x, y], i) => rect(x, y, 4, 5.5, lit.includes(i) ? 'sch-fill' : 'sch-faint'))
      .join('');
    out += text(14, 18, serial ? 'one at a time' : 'all at once');
    return svg(out, 'A long bank of document shards standing on the floor');
  },

  threads: () => {
    const targets = [
      [40, 22],
      [66, 42],
      [26, 54],
      [92, 30],
      [58, 16],
      [108, 50],
    ];
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    out += scatter(42, 11)
      .map(([x, y]) => rect(x * 0.34 + 14, y * 0.7 + 10, 3.5, 5, 'sch-faint'))
      .join('');
    out += line(170, GROUND - 4, 286, GROUND - 4, 'sch-fill') + text(196, GROUND + 12, 'claim');
    for (const [x, y] of targets) {
      out += line(200, GROUND - 4, x, y, 'sch-fill');
      out += rect(x, y - 6, 8, 11, 'sch-fill');
    }
    return svg(out, 'A claim on the floor with threads running back to cited shards');
  },

  beacons: () => {
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    for (let i = 0; i < 4; i += 1) {
      const x = 62 + i * 64;
      out += line(x, GROUND, x, 16, 'sch-fill');
      out += circle(x, GROUND, 3, 'sch-fill');
    }
    return svg(out, 'Four columns of light standing on an otherwise empty plain');
  },

  posts: (stage) => {
    const first = stage.first ?? 0;
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    for (let i = 0; i < 12; i += 1) {
      const t = i / 11;
      const x = 26 + t * 262;
      const h = 44 - t * 30;
      const here = i >= first && i < first + 6;
      out += line(x, GROUND, x, GROUND - h, here ? 'sch-fill' : 'sch-faint');
      if (here && i % 2 === 0) out += text(x - 6, GROUND - h - 6, String(i + 1).padStart(2, '0'));
    }
    return svg(out, 'Twelve numbered posts set out across open ground');
  },

  overlook: () => {
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    for (let i = 0; i < 9; i += 1) {
      const x = 28 + i * 20;
      const y = GROUND - 2 - i * 1.5;
      out += line(x - 4, y, x + 4, y, 'sch-line');
    }
    out += circle(250, 36, 4, 'sch-fill') + text(260, 40, 'here');
    return svg(out, 'A high vantage with the route behind, marked on the ground');
  },

  volumes: (stage) => {
    const boxes = [
      [20, GROUND - 56, 72, 52],
      [124, GROUND - 56, 72, 52],
      [228, GROUND - 56, 72, 52],
    ];
    /* In the process view the middle box is the exposed one, drawn in the
       accent and holding nothing. */
    const hollow = stage.mode === 'stores' ? -1 : 1;
    let out = line(8, GROUND, 312, GROUND, 'sch-faint');
    out += boxes
      .map(([x, y, w, h], i) => rect(x, y, w, h, i === hollow ? 'sch-fill-line' : 'sch-line'))
      .join('');
    for (const [x, y, w, h] of boxes.filter((_, i) => i !== hollow)) {
      out += rect(x + w / 2 - 9, y + h / 2 - 9, 18, 18, 'sch-fill');
    }
    if (stage.mode === 'stores') {
      out += line(8, GROUND - 30, 312, GROUND - 30, 'sch-fill');
      out += text(130, 24, 'one id');
    } else {
      out += line(92, GROUND - 30, 124, GROUND - 30, 'sch-fill');
      out += line(196, GROUND - 30, 228, GROUND - 30, 'sch-faint');
      out += text(96, 36, 'signed');
      out += text(146, 24, 'no key');
    }
    return svg(out, 'Three volumes standing on open ground');
  },

  edge: () => {
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    out += line(160, 16, 160, GROUND, 'sch-line');
    out += rect(24, GROUND - 48, 108, 48, 'sch-line') + text(32, GROUND - 20, 'exposed');
    out += rect(188, GROUND - 48, 108, 48, 'sch-line') + text(196, GROUND - 20, 'keys');
    out += line(132, GROUND - 32, 188, GROUND - 32, 'sch-fill');
    out += text(136, 20, 'HMAC · 300s');
    return svg(out, 'A trust boundary standing on open ground, crossed by a signed packet');
  },

  swap: () => {
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    out += rect(100, GROUND - 34, 120, 34, 'sch-line') + text(110, GROUND - 12, 'embeddings');
    out += rect(100, 30, 120, 36, 'sch-fill');
    out += line(160, 66, 160, GROUND - 34, 'sch-line');
    out += line(236, 48, 290, 48, 'sch-faint');
    out += text(244, 24, 'swap');
    return svg(out, 'A swappable head above a base resting on the ground');
  },

  shells: () => {
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    out += circle(70, 74, 5, 'sch-fill');
    for (const r of [30, 60, 96]) out += circle(70, 74, r, 'sch-line');
    out += text(104, 46, '1') + text(136, 46, '2') + text(174, 46, '6');
    return svg(out, 'Three shells expanding from one point on the floor');
  },

  stream: () => {
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    for (let i = 0; i < 22; i += 1)
      out += rect(18 + i * 9, 36, 5, 14, i < 14 ? 'sch-fill' : 'sch-faint');
    out += rect(18, GROUND - 32, 140, 32, 'sch-line') + text(26, GROUND - 12, 'report queue');
    return svg(out, 'Tokens streaming above the floor beside a report stacking on it');
  },

  gauge: () => {
    let out = line(14, GROUND, 306, GROUND, 'sch-faint');
    out += rect(18, GROUND - 80, 96, 80, 'sch-line') + text(26, 28, 'built');
    out += line(150, GROUND - 32, 302, GROUND - 32, 'sch-line');
    out += rect(214, GROUND - 44, 26, 24, 'sch-fill');
    out += text(206, GROUND - 52, '0.46–0.52');
    return svg(out, 'A solid structure on the ground beside an unmarked scale with one lit band');
  },
};

/**
 * The figure for a slide: schematic plus the staging caption. Returns null for
 * beats whose object adds nothing to the page.
 */
export function deviceFigure(slide) {
  const stage = stagingFor(slide);
  /* A beat may borrow another device's drawing — the second roadmap beat is the
     same corridor seen from further down it, and prints as that corridor. */
  const draw = devices[stage.schematic ?? stage.device];
  if (!draw) return null;
  const markup = draw(stage);
  if (!markup && !stage.caption) return null;

  const figure = document.createElement('figure');
  figure.className = 'schematic-figure';
  if (markup) figure.innerHTML = markup;
  if (stage.caption) {
    const caption = document.createElement('figcaption');
    caption.textContent = stage.caption;
    figure.append(caption);
  }
  return figure;
}

export default deviceFigure;
