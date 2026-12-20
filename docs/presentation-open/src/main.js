/**
 * Wiring.
 *
 * The flat semantic deck is built first — that copy is what assistive
 * technology reads and what the browser shows if WebGL is unavailable — then
 * the world, the engine, the rail and the export controls on top of it.
 */

import { presentation } from './presentation.data.js';
import { getTemplate, applyTemplateVars } from './templates/index.js';
import { buildSlide } from './content.js';
import { World, webglAvailable } from './world.js';
import { Engine } from './engine.js';
import { Navigator } from './navigator.js';
import { exportPdf, validatePrintDocument } from './pdf.js';

const template = getTemplate(presentation.template);
applyTemplateVars(template);

const dom = {
  app: document.getElementById('app'),
  stage: document.getElementById('stage'),
  rail: document.getElementById('rail'),
  deck: document.getElementById('deck'),
  position: document.getElementById('position'),
  total: document.getElementById('total'),
  live: document.getElementById('live'),
  prev: document.getElementById('prev'),
  next: document.getElementById('next'),
  notesToggle: document.getElementById('notes-toggle'),
  notesDrawer: document.getElementById('notes'),
  notesBody: document.getElementById('notes-body'),
  exportButton: document.getElementById('export'),
  exportNotes: document.getElementById('export-notes'),
  exportHandout: document.getElementById('export-handout'),
  exportStatus: document.getElementById('export-status'),
  deckTitle: document.getElementById('deck-title'),
  deckMeta: document.getElementById('deck-meta'),
};

dom.deckTitle.textContent = presentation.title;
dom.deckMeta.textContent = `${presentation.subtitle} · ${presentation.audience} · ${presentation.date}`;
document.title = `${presentation.title} — ${presentation.subtitle}`;
dom.total.textContent = String(presentation.slides.length);

/* --------------------------------------- the parallel semantic slide deck */

presentation.slides.forEach((slide, index) => {
  const article = buildSlide(slide, index, 'doc');
  article.id = `slide-${slide.id}`;
  article.setAttribute('aria-roledescription', 'slide');
  article.setAttribute(
    'aria-label',
    `Slide ${index + 1} of ${presentation.slides.length}: ${slide.title ?? slide.id}`,
  );
  dom.deck.append(article);
});

/* ------------------------------------------------------------------ world */

const hasWebgl = webglAvailable();
let engine = null;
let rail = null;

function announce(index) {
  const slide = presentation.slides[index];
  dom.position.textContent = String(index + 1);
  dom.live.textContent = `Slide ${index + 1} of ${presentation.slides.length}: ${slide.title ?? slide.id}`;
  dom.notesBody.textContent = slide.notes ?? 'No notes for this slide.';
  dom.prev.disabled = index === 0;
  dom.next.disabled = index === presentation.slides.length - 1;
  for (const child of dom.deck.children) child.classList.remove('is-current');
  dom.deck.children[index]?.classList.add('is-current');
  if (location.hash !== `#${slide.id}`) history.replaceState(null, '', `#${slide.id}`);
}

function indexFromHash() {
  const hash = location.hash.replace(/^#/, '');
  if (!hash) return 0;
  const byId = presentation.slides.findIndex((slide) => slide.id === hash);
  if (byId >= 0) return byId;
  const asNumber = Number.parseInt(hash, 10);
  return Number.isFinite(asNumber)
    ? Math.min(Math.max(asNumber - 1, 0), presentation.slides.length - 1)
    : 0;
}

if (hasWebgl) {
  const world = new World({
    container: dom.stage,
    template,
    slides: presentation.slides,
  });

  engine = new Engine({
    world,
    slides: presentation.slides,
    template,
    onChange: (index) => {
      announce(index);
      rail?.setActive(index);
    },
  });

  rail = new Navigator({
    mount: dom.rail,
    slides: presentation.slides,
    template,
    onSelect: (index) => engine.goTo(index),
  });

  /* The rail's miniatures ride the same frame as the world, and a rolling frame
     time is kept so the deck can be checked against a projector-grade laptop. */
  const frames = { samples: [], worst: 0 };
  const tick = engine.tick.bind(engine);
  engine.tick = (timestamp) => {
    tick(timestamp);
    rail.update(engine.delta);
    frames.samples.push(engine.delta);
    if (frames.samples.length > 240) frames.samples.shift();
    if (engine.delta > frames.worst) frames.worst = engine.delta;
  };
  window.__frames = frames;

  /* Re-proportioning measures every group, so coalesce bursts of resize events
     into one pass per frame. */
  let resizePending = 0;
  const resize = () => {
    const width = dom.stage.clientWidth;
    const height = dom.stage.clientHeight;
    if (width < 2 || height < 2) return;
    world.setSize(width, height);
    engine.reframe();
    rail.dirty = true;
  };
  const scheduleResize = () => {
    if (resizePending) return;
    resizePending = requestAnimationFrame(() => {
      resizePending = 0;
      resize();
    });
  };

  new ResizeObserver(scheduleResize).observe(dom.stage);
  resize();

  /* Web fonts change every measured height when they swap in, so re-measure
     once they have landed rather than framing the deck against the fallback. */
  document.fonts?.ready.then(scheduleResize);

  engine.goTo(indexFromHash(), { immediate: true });
  rail.setActive(engine.index);
  engine.start();

  dom.prev.addEventListener('click', () => engine.previous());
  dom.next.addEventListener('click', () => engine.next());
  window.addEventListener('hashchange', () => engine.goTo(indexFromHash()));

  window.__world = world;
} else {
  /* No WebGL: the semantic deck becomes the presentation. Navigation still
     works — it scrolls rather than travels. */
  document.documentElement.classList.add('no-webgl');
  let index = indexFromHash();

  rail = new Navigator({
    mount: dom.rail,
    slides: presentation.slides,
    template,
    onSelect: (value) => go(value),
  });

  function go(value) {
    index = Math.min(Math.max(value, 0), presentation.slides.length - 1);
    dom.deck.children[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    announce(index);
    rail.setActive(index);
  }

  window.addEventListener('keydown', (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable="true"]')
    )
      return;
    const forward = ['ArrowRight', 'ArrowDown', 'PageDown', ' '];
    const back = ['ArrowLeft', 'ArrowUp', 'PageUp'];
    if (forward.includes(event.key) && !event.shiftKey) {
      event.preventDefault();
      go(index + 1);
    } else if (back.includes(event.key) || (event.key === ' ' && event.shiftKey)) {
      event.preventDefault();
      go(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      go(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      go(presentation.slides.length - 1);
    }
  });

  dom.prev.addEventListener('click', () => go(index - 1));
  dom.next.addEventListener('click', () => go(index + 1));
  go(index);
}

/* ---------------------------------------------------------- speaker notes */

function toggleNotes(force) {
  const open = force ?? !dom.notesDrawer.classList.contains('is-open');
  dom.notesDrawer.classList.toggle('is-open', open);
  dom.notesToggle.setAttribute('aria-expanded', String(open));
  dom.notesDrawer.hidden = !open;
}
toggleNotes(false);
dom.notesToggle.addEventListener('click', () => toggleNotes());
window.addEventListener('keydown', (event) => {
  if (event.key?.toLowerCase() !== 'n' || event.metaKey || event.ctrlKey || event.altKey) return;
  if (
    event.target instanceof Element &&
    event.target.closest('input, textarea, select, [contenteditable="true"]')
  )
    return;
  toggleNotes();
});

/* -------------------------------------------------------------- PDF export */

dom.exportButton.addEventListener('click', () => {
  dom.exportStatus.textContent = 'Building the document…';
  const result = exportPdf(presentation, {
    notes: dom.exportNotes.checked,
    handout: dom.exportHandout.checked,
  });
  dom.exportStatus.textContent = result.ok
    ? 'Print dialog opened. Choose “Save as PDF”.'
    : 'Export failed — see the console.';
});

/* A DOM-level check of the export, for when a print dialog is not an option:
   `window.print()` is modal and blocks automation outright. */
if (new URLSearchParams(location.search).has('selftest')) {
  const report = {
    withoutNotes: validatePrintDocument(presentation),
    withNotes: validatePrintDocument(presentation, { notes: true }),
    handout: validatePrintDocument(presentation, { handout: true }),
  };
  console.info('[presentation] print self-test', report);
  window.__printSelfTest = report;
  document.getElementById('print-doc').innerHTML = '';
}

window.__presentation = { presentation, template, engine, rail };
