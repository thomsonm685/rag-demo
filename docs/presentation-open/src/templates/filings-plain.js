/**
 * Template: Filings Plain.
 *
 * The open cut. Where the immersive deck put you inside a thick cloud and flew
 * you through it nose-first, this one stands everything on a floor under a sky
 * and walks you sideways across it. The design job is therefore mostly the air
 * and the ground: how far you can see, where the horizon sits, how little is in
 * the frame.
 *
 * One hue family (217 ground, 202 accent), a near-black floor, one accent, and
 * no surface treatment at all — there is still no panel, because content is set
 * directly into the space beside the object it belongs to.
 *
 * Distances are authored in *template units*. One template unit is `worldScale`
 * CSS pixels, because CSS3DRenderer maps one world unit to one pixel and a world
 * authored at human scale collapses into the perspective origin.
 */

export const filingsPlain = {
  id: 'filings-plain',
  name: 'Filings Plain',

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
    /* Line work for the objects. Brighter than the immersive cut's, because
       out here a line has only the sky behind it, not a lit cloud. */
    structure: 'hsl(213, 13%, 37%)',
    floor: 'hsl(205, 18%, 55%)',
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

  /**
   * The air, the floor and the sky.
   *
   * `sky` is a single vertical gradient wrapped around the scene, so the frame
   * splits into a dark ceiling, a faint band at eye level, and a darker floor.
   * That band is the horizon: it is what makes the emptiness read as *extent*
   * rather than as a failure to draw anything.
   *
   * `fog.color` is the horizon colour on purpose. The ground grid has to melt
   * into the horizon rather than stop at a visible edge, or the plain reads as
   * a tabletop.
   */
  environment: {
    background: 'hsl(217, 24%, 4%)',
    sky: {
      zenith: 'hsl(218, 26%, 3%)',
      upper: 'hsl(216, 22%, 6%)',
      horizon: 'hsl(203, 19%, 19%)',
      lower: 'hsl(215, 22%, 8%)',
      nadir: 'hsl(217, 26%, 4%)',
    },
    fog: { color: 'hsl(203, 19%, 19%)', near: 6, far: 420 },
    /* The floor.
       Lines running with the traverse hold the plane; the lines across it are
       what tick past as you move, and are the whole reason the travel reads as
       lateral. It is a finite patch that follows the camera and snaps to its
       own spacing, which is what makes a floor you can never reach the edge of.
       `segment` caps how long any one line may be: a single line spanning the
       whole traverse is tens of thousands of pixels long at world scale and
       silently fails to rasterise — it is submitted, it is in frustum, and
       nothing appears. */
    ground: {
      from: -240,
      to: 3020,
      halfX: 250,
      halfZ: 210,
      alongStep: 22,
      acrossStep: 16,
      segment: 22,
      opacity: 0.42,
      acrossOpacity: 0.3,
    },
    lights: {
      ambient: { color: 'hsl(212, 24%, 70%)', intensity: 0.85 },
      key: { color: 'hsl(205, 30%, 92%)', intensity: 1.3, offset: [10, 18, 20] },
      rim: { color: 'hsl(202, 82%, 66%)', intensity: 0.7, offset: [-18, 6, -14] },
    },
    grain: { count: 107678, size: 0.055, opacity: 0.42 },
    /* Motes above the floor only. Below it there is nothing to light. */
    motes: { count: 1500, ceiling: 86, opacity: 0.22 },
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
    /* Longer and gentler than the immersive cut. quintInOut reaches 1.875x
       average speed at the midpoint, which on a long lateral hop reads as a
       lurch; cubicInOut peaks at 1.5x and holds a more even pace across the
       floor. The floor lines ticking past are the motion cue, and they want
       time to be read. */
    duration: 1450,
    minDuration: 780,
    easing: 'cubicInOut',
    /* The traverse is lateral, so the path bows out across the floor rather
       than vaulting over it. `lift` is deliberately small: a camera that rises
       on every hop stops reading as walking and starts reading as flying. */
    arc: 0.06,
    lift: 0.09,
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

export default filingsPlain;
