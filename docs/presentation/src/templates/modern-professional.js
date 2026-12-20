/**
 * Template: Modern Professional.
 *
 * The default template of the presentation system — a quiet architectural
 * gallery, warm off-white surfaces, charcoal type, one deep-blue accent.
 * A deck that names no template gets this one.
 *
 * It is a configuration object, not code: adding a template means adding a file
 * shaped like this one and registering it. The engine, the layouts, the
 * navigator and the PDF exporter are untouched.
 */

export const modernProfessional = {
  id: 'modern-professional',
  name: 'Modern Professional',

  colors: {
    ground: 'hsl(40, 24%, 95%)',
    surface: 'hsl(40, 20%, 92%)',
    panel: 'hsl(40, 30%, 99%)',
    panelRaised: 'hsl(40, 20%, 96%)',
    border: 'hsl(40, 12%, 84%)',
    borderStrong: 'hsl(40, 10%, 72%)',
    fg: 'hsl(215, 22%, 14%)',
    mutedFg: 'hsl(215, 10%, 42%)',
    accent: 'hsl(211, 62%, 34%)',
    accentDim: 'hsl(211, 40%, 90%)',
    rib: 'hsl(40, 16%, 88%)',
    floor: 'hsl(40, 18%, 90%)',
    particle: 'hsl(211, 30%, 60%)',
  },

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
      sans: "Inter, 'Space Grotesk', ui-sans-serif, system-ui, sans-serif",
      display: "Inter, 'Space Grotesk', ui-sans-serif, system-ui, sans-serif",
      mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    },
  },

  environment: {
    background: 'hsl(40, 24%, 95%)',
    fog: { color: 'hsl(40, 24%, 95%)', near: 16, far: 66 },
    floor: { enabled: true, drop: 5.4, gridStep: 2.2, opacity: 0.35 },
    ribs: { enabled: true, perBay: 2, height: 9.2, thickness: 0.1, spread: 11.5 },
    ceiling: { enabled: true, rise: 5.0 },
    particles: { enabled: false, count: 0, size: 0.05, opacity: 0.2, spread: 26 },
    lights: {
      ambient: { color: 'hsl(40, 20%, 90%)', intensity: 0.85 },
      key: { color: 'hsl(40, 30%, 100%)', intensity: 1.4, offset: [3.2, 5.0, 5.0] },
      rim: { color: 'hsl(211, 40%, 70%)', intensity: 0.3, offset: [-5.0, 1.4, -4.0] },
    },
  },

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
    quietDim: 0.7,
  },

  transitions: {
    duration: 900,
    minDuration: 420,
    reducedDuration: 180,
    easing: 'quintInOut',
    arcLift: 0.5,
  },

  navigator: {
    inactive: 'hsl(40, 6%, 62%)',
    inactiveBase: 'hsl(40, 8%, 78%)',
    active: 'hsl(211, 62%, 40%)',
    activeBase: 'hsl(211, 40%, 72%)',
    lift: 0.16,
    spin: 0.42,
  },

  pdf: {
    pageBackground: '#ffffff',
    ink: '#1b1f25',
    mutedInk: '#5b6472',
    rule: '#d9d6cf',
    accent: '#1f4f85',
    accentWash: '#eef2f8',
  },
};

export default modernProfessional;
