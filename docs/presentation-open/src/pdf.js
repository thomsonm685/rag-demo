/**
 * PDF export.
 *
 * The printed document is a flat fallback by necessity — you cannot travel
 * through a page. It is built from the same content builders as the world, so
 * every title, line of copy, bullet, figure, chart label, roadmap item and
 * footnote survives, text stays selectable, and charts stay vector.
 *
 * Beats whose meaning is geometry rather than prose also carry a line schematic
 * of their object and a sentence describing it (see diagrams.js), so no page is
 * ever a bare title with the idea missing.
 *
 * Default is one beat per page. A handout mode puts two on a page.
 */

import { buildSlide } from './content.js';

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
 * Open the browser's print-to-PDF flow against the generated document. The 3D
 * world is never printed; the print stylesheet hides it entirely.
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
 * Measure the printed pages for clipped content.
 *
 * `.print-slide` is a fixed-height box with `overflow: hidden`, so a page whose
 * copy does not fit loses the overflow silently — and nobody finds out until it
 * is printed. There is no way to ask the browser to lay the page out in print
 * media from script, so the print rules are lifted out of their `@media print`
 * block, applied to an off-screen box the size of the A4 landscape content
 * area, and every page measured against its own height.
 */
function measurePrintOverflow(presentation, options = {}) {
  const host = document.createElement('div');
  host.id = 'print-measure';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText =
    'position:absolute; left:-400vw; top:0; width:271mm; visibility:hidden; pointer-events:none;';

  /* Lift the print rules, minus the ones that hide the live presentation. */
  let css = '';
  for (const sheet of [...document.styleSheets]) {
    let list;
    try {
      list = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of list ?? []) {
      if (rule.type !== CSSRule.MEDIA_RULE || !rule.conditionText.includes('print')) continue;
      for (const inner of rule.cssRules) {
        if (inner.type === CSSRule.PAGE_RULE) continue;
        const selector = inner.selectorText ?? '';
        if (
          /#app|#print-doc|#stage|#rail|#deck|^html|^body|\.topbar|\.workspace|\.notes$/.test(
            selector,
          )
        ) {
          continue;
        }
        css += `#print-measure ${inner.cssText}\n`;
      }
    }
  }

  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  document.body.append(host);

  /* The document must mount *inside* the scoping element, not be it: handout
     mode puts its class on the document root, and a rule scoped
     `#print-measure .print-doc--handout` would never match if the host carried
     that class itself. The page height would quietly stay at the full-page
     value and every handout page would measure as fitting. */
  const mount = document.createElement('div');
  host.append(mount);
  buildPrintDocument(presentation, { ...options, mount });

  const pages = [...host.querySelectorAll('.print-slide')];
  const allowed = pages.map((page) => page.clientHeight);

  /* `scrollHeight` is no use here: the page's flex and grid children simply
     shrink, so the box always reports that everything fits while the text
     inside it is squeezed past its own box. Release the constraints, measure
     what the content actually wants, and compare that with what the page has. */
  const release = document.createElement('style');
  release.textContent = `
    #print-measure .print-slide { height: auto !important; overflow: visible !important; }
    #print-measure .print-slide__inner { flex: none !important; }
    #print-measure .print-slide .slide { height: auto !important;
      grid-template-rows: auto auto !important; }
    #print-measure .print-slide .slide__body { min-height: auto !important; }
    #print-measure .print-slide .slide__body > * { flex: none !important; }`;
  document.head.append(release);

  const overflowing = pages
    .map((page, index) => ({
      id: page.dataset.slideId,
      over: Math.round(page.offsetHeight - allowed[index]),
    }))
    .filter((entry) => entry.over > 2);

  release.remove();
  host.remove();
  style.remove();
  return overflowing;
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

  /* Every fact in the data has to appear somewhere on its page. */
  const missingContent = [];
  presentation.slides.forEach((slide, index) => {
    const text = (pages[index]?.textContent ?? '').replace(/\s+/g, ' ');
    const expected = [
      slide.body,
      slide.callout,
      slide.footnote,
      ...(slide.bullets ?? []),
      ...(slide.items ?? []),
      ...(slide.steps ?? []),
      ...(slide.stats ?? []).flatMap((s) => [s.value, s.label]),
      ...(slide.meta ?? []).flatMap((m) => [m.label, m.value]),
      ...(slide.columns ?? []).flatMap((c) => [c.title, c.meta, c.body, ...(c.bullets ?? [])]),
      ...(slide.chart?.series ?? []).flatMap((s) => [s.label, String(s.value), s.note]),
    ].filter(Boolean);
    for (const value of expected) {
      const needle = String(value).replace(/\s+/g, ' ').slice(0, 40);
      if (!text.includes(needle)) missingContent.push(`${slide.id}: ${needle}`);
    }
  });

  const chartSlides = presentation.slides.filter((slide) => slide.chart);
  const chartsAsSvg = chartSlides.every((slide) => {
    const page = root.querySelector(`.print-slide[data-slide-id="${slide.id}"]`);
    return Boolean(page?.querySelector('.chart svg'));
  });

  /* Pages that are mostly geometry in the world must still carry a diagram. */
  const schematics = pages.filter((page) => page.querySelector('svg.schematic')).length;

  const emptyPages = pages
    .filter((page) => (page.textContent ?? '').trim().length < 60)
    .map((page) => page.dataset.slideId);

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

  const overflowing = measurePrintOverflow(presentation, options);

  return {
    slideCount: presentation.slides.length,
    pageCount: pages.length,
    overflowing,
    orderMatches: pages.every(
      (page, index) => page.dataset.slideId === presentation.slides[index].id,
    ),
    missingTitles,
    missingContent,
    chartsAsSvg,
    schematics,
    emptyPages,
    notesFound,
    rules,
    ok:
      pages.length === presentation.slides.length &&
      missingTitles.length === 0 &&
      missingContent.length === 0 &&
      emptyPages.length === 0 &&
      overflowing.length === 0 &&
      schematics === pages.length &&
      chartsAsSvg &&
      rules.print &&
      rules.page &&
      rules.breakAfter,
  };
}

export default exportPdf;
