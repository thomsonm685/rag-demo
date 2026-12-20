/**
 * Content rendering.
 *
 * Two consumers, one source of truth:
 *
 *   `slot(slide, name)` returns one fragment of a slide's copy — a head, a
 *   single bullet, one figure, one roadmap item. The world places these in
 *   space. There is no panel: a beat is a handful of slots standing at
 *   different points, not one rectangle with everything printed on it.
 *
 *   `buildSlide(slide, index, 'doc')` returns the whole slide as a flat
 *   article. That is what assistive technology reads, what the browser shows
 *   when WebGL is unavailable, and what the PDF prints — so nothing that only
 *   exists as geometry in the world is missing from the document.
 *
 * Both call the same builders below, so a line of copy is written once.
 */

import { deviceFigure } from './diagrams.js';

/* Identifiers that should read as code wherever they appear in the copy. */
const IDENTIFIERS = [
  'mukaj/fin-mpnet-base',
  'openai:gpt-5.5',
  'documents/<id>',
  'AGENT_MODEL',
  'HMAC-SHA256',
  'rag_search',
];

const NUMERIC = /(?<![\w-])\d[\d,]*(?:\.\d+)?(?:[–-]\d[\d,]*(?:\.\d+)?)?(?![\w-])/g;

export function esc(value = '') {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Escape, then set figures and identifiers in the monospace face. */
export function fig(value = '') {
  let out = esc(value);
  for (const id of IDENTIFIERS) {
    out = out.split(esc(id)).join(`<code class="mono">${esc(id)}</code>`);
  }
  return out.replace(/(<code[\s\S]*?<\/code>)|([^<]+)/g, (match, code, text) =>
    code ? code : text.replace(NUMERIC, (n) => `<span class="mono">${n}</span>`),
  );
}

export function el(tag, className, html) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html != null) node.innerHTML = html;
  return node;
}

/* ------------------------------------------------------------- fragments */

function head(slide, mode, size = 'title') {
  const header = el('header', 'head');
  if (slide.eyebrow) header.append(el('p', 'eyebrow', fig(slide.eyebrow)));
  if (slide.title) {
    header.append(el(mode === 'doc' ? 'h2' : 'p', `title title--${size}`, fig(slide.title)));
  }
  if (slide.subtitle) header.append(el('p', 'subtitle', fig(slide.subtitle)));
  return header;
}

function bulletList(items = [], className = 'bullets') {
  const ul = el('ul', className);
  for (const item of items) ul.append(el('li', null, fig(item)));
  return ul;
}

function bulletLine(text) {
  const p = el('p', 'bullet-line', fig(text));
  return p;
}

function metaGrid(entries = []) {
  const dl = el('dl', 'meta-grid');
  for (const entry of entries) {
    dl.append(el('dt', null, esc(entry.label)));
    dl.append(el('dd', 'mono', esc(entry.value)));
  }
  return dl;
}

function statCell(stat) {
  const cell = el('div', 'stat');
  cell.append(el('p', 'stat__value mono', esc(stat.value)));
  cell.append(el('p', 'stat__label', esc(stat.label)));
  if (stat.detail) cell.append(el('p', 'stat__detail', esc(stat.detail)));
  return cell;
}

function columnBlock(column, mode, carded = false) {
  const col = el('section', `column${carded ? ' column--carded' : ''}`);
  if (column.title) col.append(el(mode === 'doc' ? 'h3' : 'p', 'column__title', fig(column.title)));
  if (column.meta) col.append(el('p', 'column__meta mono', esc(column.meta)));
  if (column.body) col.append(el('p', 'lede', fig(column.body)));
  if (column.bullets?.length) col.append(bulletList(column.bullets));
  return col;
}

function roadmapList(slide) {
  const ol = el('ol', 'roadmap');
  if (slide.startIndex) {
    ol.start = slide.startIndex;
    ol.style.setProperty('--start', String(slide.startIndex - 1));
  }
  for (const item of slide.items ?? []) ol.append(el('li', null, fig(item)));
  return ol;
}

function roadmapItem(slide, index) {
  const text = slide.items?.[index];
  if (text == null) return null;
  const wrap = el('div', 'station');
  const number = (slide.startIndex ?? 1) + index;
  wrap.append(el('p', 'station__number mono', String(number).padStart(2, '0')));
  wrap.append(el('p', 'station__text', fig(text)));
  return wrap;
}

function stepRow(steps = []) {
  const ol = el('ol', 'steps');
  for (const step of steps) ol.append(el('li', 'mono', esc(step)));
  return ol;
}

/**
 * Horizontal bar chart as inline SVG, so it stays vector in the PDF and keeps
 * its labels as real text.
 */
export function barChart(chart, mode) {
  const figure = document.createElement('figure');
  figure.className = 'chart';

  const rows = chart.series ?? [];
  const max = Math.max(...rows.map((r) => r.value), 1);
  const rowH = 54;
  const gap = 18;
  const labelW = 170;
  const valueW = 280;
  const width = 1120;
  const height = rows.length * (rowH + gap) + gap;
  const barMax = width - labelW - valueW - 24;

  const bars = rows
    .map((row, i) => {
      const y = gap + i * (rowH + gap);
      const w = Math.max(2, (row.value / max) * barMax);
      const baseline = y + rowH * 0.62;
      return `
        <g>
          <text class="chart__label" x="0" y="${baseline}">${esc(row.label)}</text>
          <rect class="chart__track" x="${labelW}" y="${y + rowH * 0.18}" width="${barMax}" height="${rowH * 0.64}" rx="3"></rect>
          <rect class="chart__bar" x="${labelW}" y="${y + rowH * 0.18}" width="${w}" height="${rowH * 0.64}" rx="3"></rect>
          <text class="chart__value mono" x="${labelW + barMax + 18}" y="${baseline}">${esc(String(row.value))}</text>
          <text class="chart__note mono" x="${labelW + barMax + 140}" y="${baseline}">${esc(row.note ?? '')}</text>
        </g>`;
    })
    .join('');

  figure.innerHTML = `
    <svg class="chart__svg" viewBox="0 0 ${width} ${height}" role="img"
         aria-label="${esc(chart.caption ?? 'Chart')}" preserveAspectRatio="xMidYMid meet">
      ${bars}
    </svg>`;

  /* Pin the aspect so flex cannot squash it: a squashed viewport silently
     drops rows off the bottom rather than rescaling. */
  figure.querySelector('svg').style.aspectRatio = `${width} / ${height}`;

  const caption = document.createElement('figcaption');
  caption.className = 'chart__caption';
  caption.innerHTML =
    `${esc(chart.caption ?? '')}` +
    (chart.unit ? ` <span class="chart__unit">— ${esc(chart.unit)}</span>` : '') +
    (chart.source ? ` <span class="chart__source">${esc(chart.source)}</span>` : '');
  figure.append(caption);

  if (mode === 'doc') {
    const table = document.createElement('table');
    table.className = 'chart__table';
    table.innerHTML =
      `<caption>${esc(chart.caption ?? '')}${chart.unit ? ` (${esc(chart.unit)})` : ''}</caption>` +
      '<thead><tr><th scope="col">Setting</th><th scope="col">Words</th><th scope="col">Searches</th></tr></thead>' +
      '<tbody>' +
      rows
        .map(
          (r) =>
            `<tr><th scope="row">${esc(r.label)}</th><td>${esc(String(r.value))}</td><td>${esc(r.note ?? '')}</td></tr>`,
        )
        .join('') +
      '</tbody>';
    figure.append(table);
  }

  return figure;
}

/* ------------------------------------------------------------------ slots */

/**
 * One fragment of a slide's copy, by name.
 *
 * Names: head, head:large, head:huge, title, eyebrow, lede, bullets, bullet:N,
 * callout, footnote, steps, meta, stats, stat:N, column:N, card:N, items,
 * item:N, chart.
 */
export function slot(slide, name, mode = 'world') {
  const [kind, argument] = String(name).split(':');
  const n = Number.parseInt(argument ?? '', 10);

  switch (kind) {
    case 'head':
      return head(slide, mode, argument || 'title');
    case 'title':
      return el(
        mode === 'doc' ? 'h2' : 'p',
        `title title--${argument || 'title'}`,
        fig(slide.title),
      );
    case 'eyebrow':
      return slide.eyebrow ? el('p', 'eyebrow', fig(slide.eyebrow)) : null;
    case 'lede':
      return slide.body ? el('p', 'lede', fig(slide.body)) : null;
    case 'bullets':
      return slide.bullets?.length ? bulletList(slide.bullets) : null;
    case 'bullet':
      return slide.bullets?.[n] != null ? bulletLine(slide.bullets[n]) : null;
    case 'callout':
      return slide.callout ? el('p', 'callout', fig(slide.callout)) : null;
    case 'footnote':
      return slide.footnote ? el('p', 'footnote', fig(slide.footnote)) : null;
    case 'steps':
      return slide.steps?.length ? stepRow(slide.steps) : null;
    case 'meta':
      return slide.meta?.length ? metaGrid(slide.meta) : null;
    case 'stats':
      if (!slide.stats?.length) return null;
      {
        const grid = el('div', 'stats');
        grid.style.setProperty('--stat-columns', String(Math.min(slide.stats.length, 4)));
        for (const stat of slide.stats) grid.append(statCell(stat));
        return grid;
      }
    case 'stat':
      return slide.stats?.[n] ? statCell(slide.stats[n]) : null;
    case 'column':
      return slide.columns?.[n] ? columnBlock(slide.columns[n], mode, false) : null;
    case 'card':
      return slide.columns?.[n] ? columnBlock(slide.columns[n], mode, true) : null;
    case 'items':
      return slide.items?.length ? roadmapList(slide) : null;
    case 'item':
      return roadmapItem(slide, n);
    case 'chart':
      return slide.chart ? barChart(slide.chart, mode) : null;
    default:
      return null;
  }
}

/* -------------------------------------------------- the flat, whole slide */

/**
 * Every slot a slide owns, in reading order. The document build walks this, so
 * a field added to the data appears in the PDF without a second edit.
 */
function documentSlots(slide) {
  const order = [];
  order.push(slide.type === 'title' || slide.type === 'section' ? 'head:large' : 'head');
  order.push('lede');
  if (slide.meta?.length) order.push('meta');
  if (slide.stats?.length) order.push('stats');
  if (slide.bullets?.length) order.push('bullets');
  if (slide.columns?.length) order.push('columns');
  if (slide.chart) order.push('chart');
  if (slide.items?.length) order.push('items');
  if (slide.steps?.length) order.push('steps');
  if (slide.callout) order.push('callout');
  if (slide.footnote) order.push('footnote');
  return order;
}

/**
 * Build one slide as a flat article: the semantic copy, the no-WebGL fallback
 * and the printed page.
 *
 * Where a beat carries its meaning in geometry rather than prose, a schematic
 * of that object and a one-line description of it are appended, so the page is
 * never a bare title.
 */
export function buildSlide(slide, index, mode = 'doc', { diagram = true } = {}) {
  const root = document.createElement(mode === 'doc' ? 'article' : 'div');
  root.className = `slide slide--${slide.type}${slide.quiet ? ' slide--quiet' : ''}`;
  root.dataset.slideId = slide.id;

  const body = el('div', 'slide__body');

  for (const name of documentSlots(slide)) {
    if (name === 'columns') {
      const grid = el('div', `columns columns--${slide.columns.length}`);
      const carded = slide.type === 'comparison';
      for (const column of slide.columns) grid.append(columnBlock(column, mode, carded));
      body.append(grid);
      continue;
    }
    const node = slot(slide, name, mode);
    if (!node) continue;
    if (name.startsWith('head')) root.append(node);
    else body.append(node);
  }

  root.append(body);

  if (diagram) {
    const figure = deviceFigure(slide);
    if (figure) root.append(figure);
  }

  const number = el('p', 'slide__index mono');
  number.textContent = String(index + 1).padStart(2, '0');
  root.append(number);

  return root;
}

export default buildSlide;
