/**
 * Template: Filings Void.
 *
 * The immersive cut. One hue (217), near-black ground, a single accent, and no
 * surface treatment at all — there is no panel to style, because content is set
 * directly into the space. What a template defines here is the air: fog, light,
 * the accent, the type scale, how the camera moves, and how the print document
 * reads.
 *
 * Distances are authored in *template units*. One template unit is `worldScale`
 * CSS pixels, because CSS3DRenderer maps one world unit to one pixel and a world
 * authored at human scale collapses into the perspective origin.
 */

export const filingsVoid = {
  id: 'filings-void',
  name: 'Filings Void',

  colors: {
    ground: 'hsl(217, 24%, 4%)',
    surface: 'hsl(217, 20%, 7%)',
    panel: 'hsl(217, 18%, 9%)',
    panelRaised: 'hsl(217, 14%, 13%)',
    border: 'hsl(217, 12%, 18%)',
    borderStrong: 'hsl(217, 12%, 30%)',
    fg: 'hsl(210, 20%, 97%)',
    mutedFg: 'hsl(217, 8%, 58%)',
    accent: 'hsl(202, 82%, 66%)',
    accentDim: 'hsl(205, 30%, 16%)',
    shard: 'hsl(214, 14%, 24%)',
    shardLit: 'hsl(202, 70%, 62%)',
    grain: 'hsl(210, 30%, 44%)',
    structure: 'hsl(215, 14%, 20%)',
    floor: 'hsl(217, 22%, 5%)',
  },

  /* Unitless, applied as `calc(var(--size-x) * 1em)`, so one scale drives both
     the pixel-authored world type and the point-based print document. */
  type: {
    eyebrow: 0.74,
    title: 2.35,
    titleLarge: 3.6,
    titleHuge: 4.4,
    subtitle: 1.2,
    body: 1,
    bullet: 0.96,
    meta: 0.72,
    stat: 3.4,
    footnote: 0.7,
    fonts: {
      sans: "'Space Grotesk', Inter, ui-sans-serif, system-ui, sans-serif",
      display: "'Oxanium', 'Space Grotesk', ui-sans-serif, system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    },
  },

  /* The air. `fog.far` is a default; each beat may pull it in or push it out,
     which is how the corpus resolves from a fogged interior into its full extent. */
  environment: {
    background: 'hsl(217, 24%, 4%)',
    fog: { color: 'hsl(217, 24%, 4%)', near: 4, far: 150 },
    lights: {
      ambient: { color: 'hsl(212, 24%, 70%)', intensity: 0.9 },
      key: { color: 'hsl(205, 30%, 92%)', intensity: 1.35, offset: [8, 14, 16] },
      rim: { color: 'hsl(202, 82%, 66%)', intensity: 0.75, offset: [-16, 4, -12] },
    },
    grain: { count: 107678, size: 0.055, opacity: 0.5 },
  },

  stage: {
    worldScale: 100,
    fov: 42,
    /* Framing margin around a beat's type. Forms are allowed to bleed off the
       edges; the words are not. */
    framingMargin: 1.34,
    framingMarginNarrow: 1.12,
    /* How far the aim drifts from the type toward the beat's object. */
    objectBias: 0.18,
    /* Settled idle drift, as a fraction of the framing distance. */
    idleAmplitude: 0.014,
    idleSpeed: 0.1,
  },

  transitions: {
    duration: 1050,
    minDuration: 480,
    easing: 'quintInOut',
    /* Travel bows outward rather than cutting a straight line through the field. */
    arc: 0.16,
  },

  navigator: {
    inactive: 'hsl(217, 6%, 32%)',
    inactiveBase: 'hsl(217, 8%, 18%)',
    active: 'hsl(202, 82%, 66%)',
    activeBase: 'hsl(205, 28%, 26%)',
    lift: 0.14,
    spin: 0.5,
  },

  pdf: {
    pageBackground: '#ffffff',
    ink: '#13161b',
    mutedInk: '#5b6472',
    rule: '#d7dbe2',
    accent: '#1f5f8f',
    accentWash: '#eef3f8',
  },
};

export default filingsVoid;
