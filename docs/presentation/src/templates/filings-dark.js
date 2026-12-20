/**
 * Template: Filings Dark.
 *
 * The product's own visual language, carried into a room. One hue (217), four
 * lightnesses, elevation expressed as lightness rather than shadow, monospace
 * for every figure and identifier. One accent, used sparingly.
 *
 * Numeric type tokens are unitless on purpose: the same scale drives the
 * pixel-authored 3D panel and the point-based print document.
 */

export const filingsDark = {
  id: 'filings-dark',
  name: 'Filings Dark',

  /* Colours. CSS strings; the scene parses them with THREE.Color.setStyle. */
  colors: {
    ground: 'hsl(217, 20%, 6%)',
    surface: 'hsl(217, 18%, 9%)',
    panel: 'hsl(217, 16%, 11%)',
    panelRaised: 'hsl(217, 12%, 15%)',
    border: 'hsl(217, 12%, 20%)',
    borderStrong: 'hsl(217, 12%, 28%)',
    fg: 'hsl(0, 0%, 96%)',
    mutedFg: 'hsl(217, 6%, 56%)',
    accent: 'hsl(210, 70%, 68%)',
    accentDim: 'hsl(210, 25%, 18%)',
    rib: 'hsl(217, 14%, 16%)',
    floor: 'hsl(217, 18%, 8%)',
    particle: 'hsl(210, 40%, 60%)',
  },

  /* Unitless numeric scale, applied with `calc(var(--size-x) * 1em)`. */
  type: {
    eyebrow: 0.76,
    title: 2.5,
    titleLarge: 3.4,
    subtitle: 1.25,
    body: 1.02,
    bullet: 0.98,
    meta: 0.74,
    stat: 3.2,
    footnote: 0.72,
    fonts: {
      sans: "'Space Grotesk', Inter, ui-sans-serif, system-ui, sans-serif",
      display: "'Oxanium', 'Space Grotesk', ui-sans-serif, system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    },
  },

  /* The room. Distances are in template units; the scene multiplies by worldScale. */
  environment: {
    background: 'hsl(217, 20%, 6%)',
    fog: { color: 'hsl(217, 20%, 6%)', near: 16, far: 78 },
    floor: { enabled: true, drop: 5.4, gridStep: 2.2, opacity: 0.85 },
    ribs: { enabled: true, perBay: 2, height: 9.2, thickness: 0.11, spread: 11.5 },
    ceiling: { enabled: true, rise: 5.0 },
    particles: { enabled: true, count: 260, size: 0.05, opacity: 0.4, spread: 26 },
    lights: {
      ambient: { color: 'hsl(217, 20%, 60%)', intensity: 0.55 },
      key: { color: 'hsl(210, 45%, 85%)', intensity: 1.6, offset: [3.2, 5.0, 5.0] },
      rim: { color: 'hsl(210, 70%, 68%)', intensity: 0.5, offset: [-5.0, 1.4, -4.0] },
    },
  },

  /* Panel geometry and camera framing. */
  stage: {
    worldScale: 100,
    panelWidth: 12.8,
    aspectLandscape: 16 / 9,
    aspectPortrait: 0.86,
    framingMargin: 1.06,
    spacingFactor: 1.9,
    lateralSway: 2.4,
    verticalSway: 0.55,
    panelYaw: 0.1,
    quietDim: 0.55,
  },

  transitions: {
    duration: 900,
    minDuration: 420,
    reducedDuration: 180,
    easing: 'quintInOut',
    arcLift: 0.5,
  },

  navigator: {
    inactive: 'hsl(217, 6%, 34%)',
    inactiveBase: 'hsl(217, 8%, 22%)',
    active: 'hsl(210, 70%, 68%)',
    activeBase: 'hsl(210, 30%, 30%)',
    lift: 0.16,
    spin: 0.42,
  },

  pdf: {
    pageBackground: '#ffffff',
    ink: '#13161b',
    mutedInk: '#5b6472',
    rule: '#d7dbe2',
    accent: '#1f4f85',
    accentWash: '#eef2f8',
  },
};

export default filingsDark;
