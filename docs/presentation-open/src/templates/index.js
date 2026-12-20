/**
 * Template registry.
 *
 * Adding a style means adding a configuration file and one line here. No part
 * of the world, the engine, the slot renderer, the rail or the exporter forks.
 */

import filingsPlain from './filings-plain.js';

export const templates = {
  [filingsPlain.id]: filingsPlain,
};

export const DEFAULT_TEMPLATE = filingsPlain.id;

/**
 * The deck data is shared verbatim with the other two cuts, so it still names
 * their template id. An unknown id falls through to the default, which is how
 * this cut restages the same content without editing a word of it.
 */
export function getTemplate(id) {
  return templates[id] ?? templates[DEFAULT_TEMPLATE];
}

/**
 * Push a template's tokens into CSS custom properties. The world type, the
 * semantic deck and the print document all read from here, so colour and type
 * have one source of truth and no second set of values to keep in sync.
 */
export function applyTemplateVars(template, root = document.documentElement) {
  const { colors, type, pdf } = template;

  for (const [key, value] of Object.entries(colors)) {
    root.style.setProperty(`--c-${kebab(key)}`, value);
  }
  for (const [key, value] of Object.entries(type)) {
    if (typeof value === 'number') root.style.setProperty(`--size-${kebab(key)}`, String(value));
  }
  for (const [key, value] of Object.entries(type.fonts)) {
    root.style.setProperty(`--font-${kebab(key)}`, value);
  }
  for (const [key, value] of Object.entries(pdf)) {
    root.style.setProperty(`--print-${kebab(key)}`, value);
  }
  root.dataset.template = template.id;
}

function kebab(value) {
  return value.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

export default templates;
