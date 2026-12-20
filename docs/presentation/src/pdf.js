/**
 * PDF export.
 *
 * The export is a document, not a photograph of the viewport. It is built from
 * the same slide data and the same layout builders as the room, so every title,
 * bullet, figure, caption, chart label and footnote survives, and the text stays
 * selectable and searchable. Charts remain inline SVG.
 *
 * Default is one slide per page. A handout mode puts two on a page.
 */

import { buildSlide } from './layouts.js';

export function buildPrintDocument(presentation, { notes = false, handout = false, mount } = {}) {
  const root = mount ?? document.getElementById('print-doc');
  root.innerHTML = '';
  root.className = `print-doc${handout ? ' print-doc--handout' : ''}${notes ? ' print-doc--notes' : ''}`;

  const total = presentation.slides.length;

  presentation.slides.forEach((slide, index) => {
    const page = document.createElement('section');
    page.className = 'print-slide';
    page.dataset.slideId = slide.id;

    const inner = document.createElement('div');
    inner.className = 'print-slide__inner';
    inner.append(buildSlide(slide, index, 'doc'));
    page.append(inner);

    if (notes && slide.notes) {
      const aside = document.createElement('aside');
      aside.className = 'print-notes';
      const heading = document.createElement('h3');
      heading.textContent = 'Speaker notes';
      const body = document.createElement('p');
      body.textContent = slide.notes;
      aside.append(heading, body);
      page.append(aside);
    }

    const foot = document.createElement('footer');
    foot.className = 'print-slide__foot';
    const left = document.createElement('span');
    left.textContent = `${presentation.title} — ${presentation.subtitle}`;
    const right = document.createElement('span');
    right.className = 'mono';
    right.textContent = `${String(index + 1).padStart(2, '0')} / ${total}`;
    foot.append(left, right);
    page.append(foot);

    root.append(page);
  });

  return root;
}

/**
 * Open the browser's print-to-PDF flow against the generated document.
 * The 3D stage is never printed; the print stylesheet hides it entirely.
 */
export function exportPdf(presentation, options = {}) {
  try {
    buildPrintDocument(presentation, options);
    document.documentElement.classList.add('is-printing');
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
        document.documentElement.classList.remove('is-printing');
      }, 60);
    });
    return { ok: true };
  } catch (error) {
    document.documentElement.classList.remove('is-printing');
    console.error('[presentation] PDF export failed', error);
    return { ok: false, error };
  }
}

/**
 * Assert the export without opening a print dialog — `window.print()` is modal
 * and blocks automation outright, so the document and the stylesheet are
 * checked against the DOM instead.
 */
export function validatePrintDocument(presentation, options = {}) {
  const root = buildPrintDocument(presentation, {
    ...options,
    mount: document.getElementById('print-doc'),
  });
  const pages = [...root.querySelectorAll('.print-slide')];

  const missingTitles = presentation.slides
    .map((slide, index) => {
      const text = pages[index]?.textContent ?? '';
      const title = slide.title ?? '';
      return title && !text.includes(title.slice(0, 24)) ? slide.id : null;
    })
    .filter(Boolean);

  const chartSlides = presentation.slides.filter((slide) => slide.chart);
  const chartsAsSvg = chartSlides.every((slide) => {
    const page = root.querySelector(`.print-slide[data-slide-id="${slide.id}"]`);
    return Boolean(page?.querySelector('svg'));
  });

  const notesFound = root.querySelectorAll('.print-notes').length;

  /* A single syntax error drops a whole @media block silently, so walk the
     stylesheets and confirm the rules actually parsed. */
  const rules = { print: false, page: false, breakAfter: false };
  for (const sheet of [...document.styleSheets]) {
    let list;
    try {
      list = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of list ?? []) {
      if (rule.type === CSSRule.MEDIA_RULE && rule.conditionText.includes('print')) {
        rules.print = true;
        for (const inner of rule.cssRules) {
          if (inner.type === CSSRule.PAGE_RULE) rules.page = true;
          if (inner.cssText?.includes('break-after: page')) rules.breakAfter = true;
        }
      }
      if (rule.type === CSSRule.PAGE_RULE) rules.page = true;
    }
  }

  return {
    slideCount: presentation.slides.length,
    pageCount: pages.length,
    orderMatches: pages.every(
      (page, index) => page.dataset.slideId === presentation.slides[index].id,
    ),
    missingTitles,
    chartsAsSvg,
    notesFound,
    rules,
    ok:
      pages.length === presentation.slides.length &&
      missingTitles.length === 0 &&
      chartsAsSvg &&
      rules.print &&
      rules.page &&
      rules.breakAfter,
  };
}

export default exportPdf;
