/**
 * Flat schematics of the spatial objects.
 *
 * The printed document cannot travel through the room, so each beat's object is
 * redrawn here as a small line diagram and captioned in one sentence. Pure SVG,
 * so it stays vector in the PDF and legible in grayscale. A page therefore
 * always carries the beat's idea even when the beat's idea was a shape.
 */

import { stagingFor } from './staging.js';

const W = 320;
const H = 140;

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
  void: () =>
    svg(
      `${line(14, 70, 306, 70, 'sch-faint')}${circle(160, 70, 3, 'sch-fill')}`,
      'Empty space with a single point',
    ),

  ladder: () => {
    let out = '';
    for (let i = 0; i < 5; i += 1) {
      const y = 24 + i * 23;
      const inset = i * 14;
      out += line(24 + inset, y, 150 + inset * 0.2, y, i === 0 ? 'sch-fill' : 'sch-line');
      out += text(162 + inset * 0.2, y + 4, `0${i + 1}`);
    }
    return svg(out, 'Five rungs receding into depth');
  },

  field: (stage) => {
    const points = scatter(90);
    const mode = stage.mode ?? 'parallel';
    const lit =
      mode === 'serial' ? [40] : mode === 'overview' ? [] : [5, 18, 33, 47, 61, 72, 80, 86];
    let out = points
      .map(([x, y], i) => rect(x, y, 4, 5.5, lit.includes(i) ? 'sch-fill' : 'sch-faint'))
      .join('');
    if (mode === 'serial') out += line(40, 118, 120, 118, 'sch-fill') + text(126, 122, 'read');
    if (mode === 'overview') {
      out += rect(12, 14, W - 24, H - 28, 'sch-line');
      for (let i = 0; i < 4; i += 1) out += line(60 + i * 60, H - 14, 60 + i * 60, 18, 'sch-fill');
    }
    return svg(out, 'A field of document shards');
  },

  threads: () => {
    const targets = [
      [250, 26],
      [284, 56],
      [268, 92],
      [236, 116],
      [296, 20],
      [220, 70],
    ];
    let out = rect(14, 52, 86, 36, 'sch-line') + text(22, 74, 'claim');
    for (const [x, y] of targets) {
      out += line(100, 70, x, y, 'sch-fill');
      out += rect(x, y - 6, 8, 11, 'sch-fill');
    }
    return svg(out, 'A claim with threads running back to cited shards');
  },

  corridor: () => {
    let out = line(20, 10, 150, 68, 'sch-faint') + line(20, 130, 150, 72, 'sch-faint');
    for (let i = 0; i < 8; i += 1) {
      const t = i / 8;
      const y = 22 + t * 44;
      const x = 24 + t * 110;
      out += line(x, y, x + 26 - t * 18, y, 'sch-fill');
      out += line(x, H - y, x + 26 - t * 18, H - y, 'sch-fill');
    }
    out += text(236, 74, '12 items');
    return svg(out, 'A corridor with items placed along it');
  },

  overlook: () =>
    svg(
      `${line(20, 110, 300, 110, 'sch-line')}${line(60, 110, 150, 40, 'sch-faint')}` +
        `${line(260, 110, 170, 40, 'sch-faint')}${circle(160, 28, 4, 'sch-fill')}`,
      'A high vantage point above the route travelled',
    ),

  volumes: (stage) => {
    const boxes = [
      [20, 44, 72, 52],
      [124, 44, 72, 52],
      [228, 44, 72, 52],
    ];
    /* In the process view the middle box is the exposed one, drawn in the
       accent and holding nothing. */
    const hollow = stage.mode === 'stores' ? -1 : 1;
    let out = boxes
      .map(([x, y, w, h], i) => rect(x, y, w, h, i === hollow ? 'sch-fill-line' : 'sch-line'))
      .join('');
    for (const [x, y, w, h] of boxes.filter((_, i) => i !== hollow)) {
      out += rect(x + w / 2 - 9, y + h / 2 - 9, 18, 18, 'sch-fill');
    }
    if (stage.mode === 'stores') {
      out += line(8, 70, 312, 70, 'sch-fill');
      out += text(130, 118, 'one id');
    } else {
      out += line(92, 70, 124, 70, 'sch-fill');
      out += line(196, 70, 228, 70, 'sch-faint');
      out += text(96, 36, 'signed');
      out += text(146, 118, 'no key');
    }
    return svg(out, 'Three volumes in space');
  },

  edge: () => {
    let out = line(160, 8, 160, 132, 'sch-line');
    out += rect(24, 46, 108, 48, 'sch-line') + text(32, 74, 'exposed');
    out += rect(188, 46, 108, 48, 'sch-line') + text(196, 74, 'keys');
    out += line(132, 62, 188, 62, 'sch-fill');
    out += text(136, 118, 'HMAC · 300s');
    return svg(out, 'A trust boundary crossed by a signed, expiring packet');
  },

  swap: () => {
    let out = rect(100, 84, 120, 36, 'sch-line') + text(110, 108, 'embeddings');
    out += rect(100, 30, 120, 36, 'sch-fill');
    out += line(160, 66, 160, 84, 'sch-line');
    out += line(236, 48, 290, 48, 'sch-faint');
    out += text(244, 24, 'swap');
    return svg(out, 'A swappable head above a fixed base');
  },

  shells: () => {
    let out = circle(70, 70, 5, 'sch-fill');
    for (const r of [34, 68, 110]) out += circle(70, 70, r, 'sch-line');
    out += text(104, 46, '1') + text(140, 46, '2') + text(182, 46, '6');
    return svg(out, 'Three nested shells expanding from one point');
  },

  stream: () => {
    let out = '';
    for (let i = 0; i < 22; i += 1)
      out += rect(18 + i * 9, 44, 5, 14, i < 14 ? 'sch-fill' : 'sch-faint');
    out += rect(18, 86, 140, 34, 'sch-line') + text(26, 108, 'report queue');
    return svg(out, 'Tokens streaming along a line beside a queued report');
  },

  gauge: () => {
    let out = rect(18, 40, 96, 80, 'sch-line') + text(26, 134, 'built');
    out += line(150, 100, 302, 100, 'sch-line');
    out += rect(214, 88, 26, 24, 'sch-fill');
    out += text(206, 76, '0.46–0.52');
    return svg(out, 'A solid structure beside an unmarked scale with one lit band');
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
