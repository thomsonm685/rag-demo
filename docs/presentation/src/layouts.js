/**
 * Slide layouts.
 *
 * One composition per semantic slide type, built as real DOM. The same builder
 * produces the panel that hangs in the 3D room, the parallel semantic document
 * read by assistive technology and the non-WebGL fallback, and the pages of the
 * print export — so a slide is authored once and never retyped.
 *
 * `mode` is 'panel' (aria-hidden; the room's copy) or 'doc' (the semantic copy).
 */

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
  // Skip anything already inside a tag we just inserted.
  return out.replace(/(<code[\s\S]*?<\/code>)|([^<]+)/g, (match, code, text) =>
    code ? code : text.replace(NUMERIC, (n) => `<span class="mono">${n}</span>`),
  );
}

function el(tag, className, html) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html != null) node.innerHTML = html;
  return node;
}

function head(slide, mode, { titleSize = 'title' } = {}) {
  const header = el('header', 'slide__head');
  if (slide.eyebrow) header.append(el('p', 'eyebrow', fig(slide.eyebrow)));
  if (slide.title) {
    const h = el(
      mode === 'doc' ? 'h2' : 'p',
      `slide__title slide__title--${titleSize}`,
      fig(slide.title),
    );
    header.append(h);
  }
  if (slide.subtitle) header.append(el('p', 'slide__subtitle', fig(slide.subtitle)));
  return header;
}

function bulletList(items = [], className = 'bullets') {
  const ul = el('ul', className);
  for (const item of items) ul.append(el('li', null, fig(item)));
  return ul;
}

function foot(slide) {
  if (!slide.footnote) return null;
  return el('p', 'footnote', fig(slide.footnote));
}

function callout(slide) {
  if (!slide.callout) return null;
  return el('p', 'callout', fig(slide.callout));
}

/* ------------------------------------------------------------------ types */

const layouts = {
  title(slide, mode) {
    const body = el('div', 'slide__body');
    if (slide.body) body.append(el('p', 'lede', fig(slide.body)));
    if (slide.meta?.length) {
      const dl = el('dl', 'meta-grid');
      for (const entry of slide.meta) {
        dl.append(el('dt', null, esc(entry.label)));
        dl.append(el('dd', 'mono', esc(entry.value)));
      }
      body.append(dl);
    }
    return [head(slide, mode, { titleSize: 'large' }), body];
  },

  agenda(slide, mode) {
    const body = el('div', 'slide__body');
    if (slide.body) body.append(el('p', 'lede', fig(slide.body)));
    const ol = el('ol', 'agenda');
    for (const item of slide.bullets ?? []) ol.append(el('li', null, fig(item)));
    body.append(ol);
    const note = callout(slide);
    if (note) body.append(note);
    return [head(slide, mode), body];
  },

  content(slide, mode) {
    const body = el('div', 'slide__body');
    if (slide.body) body.append(el('p', 'lede', fig(slide.body)));
    if (slide.bullets?.length) body.append(bulletList(slide.bullets));
    const note = callout(slide);
    if (note) body.append(note);
    return [head(slide, mode), body, foot(slide)];
  },

  split(slide, mode) {
    const body = el('div', 'slide__body');
    if (slide.body) body.append(el('p', 'lede', fig(slide.body)));
    const grid = el('div', 'columns columns--2');
    for (const column of slide.columns ?? []) {
      const col = el('section', 'column');
      if (column.title)
        col.append(el(mode === 'doc' ? 'h3' : 'p', 'column__title', fig(column.title)));
      if (column.meta) col.append(el('p', 'column__meta mono', esc(column.meta)));
      if (column.body) col.append(el('p', null, fig(column.body)));
      if (column.bullets?.length) col.append(bulletList(column.bullets));
      grid.append(col);
    }
    body.append(grid);
    const note = callout(slide);
    if (note) body.append(note);
    return [head(slide, mode), body, foot(slide)];
  },

  comparison(slide, mode) {
    const body = el('div', 'slide__body');
    const grid = el('div', `columns columns--${slide.columns?.length ?? 2}`);
    for (const column of slide.columns ?? []) {
      const col = el('section', 'column column--carded');
      if (column.title)
        col.append(el(mode === 'doc' ? 'h3' : 'p', 'column__title', fig(column.title)));
      if (column.meta) col.append(el('p', 'column__meta mono', esc(column.meta)));
      if (column.bullets?.length) col.append(bulletList(column.bullets));
      grid.append(col);
    }
    body.append(grid);
    const note = callout(slide);
    if (note) body.append(note);
    return [head(slide, mode), body, foot(slide)];
  },

  stat(slide, mode) {
    const body = el('div', 'slide__body');
    if (slide.body) body.append(el('p', 'lede', fig(slide.body)));
    if (slide.stats?.length) {
      const grid = el('div', 'stats');
      /* Four long figures do not fit one row at the display size — pair them.
         Three or fewer keep a single row. */
      const count = slide.stats.length;
      grid.style.setProperty('--stat-columns', String(count <= 3 ? count : count === 4 ? 2 : 3));
      for (const stat of slide.stats) {
        const cell = el('div', 'stat');
        cell.append(el('p', 'stat__value mono', esc(stat.value)));
        cell.append(el('p', 'stat__label', esc(stat.label)));
        if (stat.detail) cell.append(el('p', 'stat__detail', esc(stat.detail)));
        grid.append(cell);
      }
      body.append(grid);
    }
    return [head(slide, mode), body, foot(slide)];
  },

  section(slide, mode) {
    const body = el('div', 'slide__body');
    if (slide.body) body.append(el('p', 'lede', fig(slide.body)));
    return [head(slide, mode, { titleSize: 'large' }), body];
  },

  /** The quiet slides. The speaker is talking or screen-sharing over these. */
  marker(slide, mode) {
    const body = el('div', 'slide__body');
    if (slide.body) body.append(el('p', 'lede', fig(slide.body)));
    if (slide.steps?.length) {
      const ol = el('ol', 'steps');
      for (const step of slide.steps) ol.append(el('li', 'mono', esc(step)));
      body.append(ol);
    }
    return [head(slide, mode, { titleSize: 'large' }), body, foot(slide)];
  },

  roadmap(slide, mode) {
    const body = el('div', 'slide__body');
    const ol = el('ol', 'roadmap');
    if (slide.startIndex) {
      ol.start = slide.startIndex;
      /* The markers are CSS counters, so the numbering offset has to be a
         custom property as well as the list's own start attribute. */
      ol.style.setProperty('--start', String(slide.startIndex - 1));
    }
    for (const item of slide.items ?? []) ol.append(el('li', null, fig(item)));
    body.append(ol);
    const note = callout(slide);
    if (note) body.append(note);
    return [head(slide, mode), body, foot(slide)];
  },

  chart(slide, mode) {
    const body = el('div', 'slide__body');
    if (slide.body) body.append(el('p', 'lede', fig(slide.body)));
    if (slide.chart) body.append(barChart(slide.chart, mode));
    const note = callout(slide);
    if (note) body.append(note);
    return [head(slide, mode), body, foot(slide)];
  },

  closing(slide, mode) {
    const body = el('div', 'slide__body');
    if (slide.body) body.append(el('p', 'lede', fig(slide.body)));
    if (slide.bullets?.length) body.append(bulletList(slide.bullets));
    return [head(slide, mode, { titleSize: 'large' }), body, foot(slide)];
  },
};

/**
 * Horizontal bar chart as inline SVG, so it stays vector in the PDF and keeps
 * its labels as real text. Values are drawn to scale; the paired figure for
 * each row is printed beside it rather than encoded in a second axis.
 */
function barChart(chart, mode) {
  const figure = document.createElement('figure');
  figure.className = 'chart';

  const rows = chart.series ?? [];
  const max = Math.max(...rows.map((r) => r.value), 1);
  const rowH = 54;
  const gap = 18;
  const labelW = 160;
  const valueW = 260;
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
          <text class="chart__note mono" x="${labelW + barMax + 130}" y="${baseline}">${esc(row.note ?? '')}</text>
        </g>`;
    })
    .join('');

  const svg = `
    <svg class="chart__svg" viewBox="0 0 ${width} ${height}" role="img"
         aria-label="${esc(chart.caption ?? 'Chart')}" preserveAspectRatio="xMidYMid meet">
      ${bars}
    </svg>`;

  figure.innerHTML = svg;

  /* Pin the drawing's aspect so flex cannot squash it: a squashed viewport
     silently drops rows off the bottom rather than rescaling. */
  figure.querySelector('svg').style.aspectRatio = `${width} / ${height}`;

  const caption = document.createElement('figcaption');
  caption.className = 'chart__caption';
  caption.innerHTML =
    `${esc(chart.caption ?? '')}` +
    (chart.unit ? ` <span class="chart__unit">— ${esc(chart.unit)}</span>` : '') +
    (chart.source ? ` <span class="chart__source">${esc(chart.source)}</span>` : '');
  figure.append(caption);

  if (mode === 'doc') {
    /* A table carries the same numbers for anything that cannot read the SVG. */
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

/**
 * Build one slide's DOM.
 *
 * @param {object} slide
 * @param {number} index zero-based position in the deck
 * @param {'panel'|'doc'} mode
 */
export function buildSlide(slide, index, mode = 'panel') {
  const root = document.createElement(mode === 'doc' ? 'article' : 'div');
  root.className = `slide slide--${slide.type}${slide.quiet ? ' slide--quiet' : ''}`;
  root.dataset.slideId = slide.id;

  const build = layouts[slide.type] ?? layouts.content;
  for (const part of build(slide, mode)) if (part) root.append(part);

  const index_ = document.createElement('p');
  index_.className = 'slide__index mono';
  index_.textContent = String(index + 1).padStart(2, '0');
  root.append(index_);

  return root;
}

export const slideTypes = Object.keys(layouts);
export default buildSlide;
