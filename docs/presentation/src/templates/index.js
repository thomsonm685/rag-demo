/**
 * Template registry.
 *
 * Adding a style means adding a configuration file and one line here. No part
 * of the engine, the layouts, the navigator or the exporter is forked.
 */

import modernProfessional from './modern-professional.js';
import filingsDark from './filings-dark.js';

export const templates = {
  [modernProfessional.id]: modernProfessional,
  [filingsDark.id]: filingsDark,
};

/** The default template. A deck that names no template renders in this one. */
export const DEFAULT_TEMPLATE = modernProfessional.id;

export function getTemplate(id) {
  return templates[id] ?? templates[DEFAULT_TEMPLATE];
}

/**
 * Push a template's tokens into CSS custom properties. Both the 3D panels and
 * the print document read from here, so there is one source of truth for
 * colour and type and no second set of values to keep in sync.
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
