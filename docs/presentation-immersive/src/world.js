/**
 * The world.
 *
 * One continuous space. WebGL draws the objects; CSS3DRenderer draws the copy as
 * real DOM standing in that space — selectable, searchable, crisp at any camera
 * distance. Both are driven by one shared PerspectiveCamera, which is what makes
 * a single transition move the objects and the words together.
 *
 * There is no panel. A beat is a few columns of type positioned in the world
 * next to an object that means something. Framing is computed from the type:
 * the words are always wholly in shot, and the objects are allowed to bleed off
 * the edges, because framing every form in full pushes the words too far back
 * to read.
 *
 * World scale: CSS3DRenderer maps one world unit to one CSS pixel, so template
 * distances are multiplied by `worldScale` here. A world authored at raw human
 * scale collapses into the perspective origin and renders nothing, silently.
 */

import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { slot } from './content.js';
import { stagingFor } from './staging.js';
import { DeviceKit } from './devices.js';

const UP = new THREE.Vector3(0, 1, 0);

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/* ------------------------------------------------------- renderer adapter */

/** The only place that knows which GPU renderer is in use. */
class WebGLStageRenderer {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.domElement = this.renderer.domElement;
    this.lost = false;

    this.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.lost = true;
      this.domElement.style.visibility = 'hidden';
    });
    this.domElement.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.domElement.style.visibility = '';
    });
  }

  setSize(width, height) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(width, height, false);
  }

  setClearColor(color) {
    this.renderer.setClearColor(color, 1);
  }

  render(scene, camera) {
    if (this.lost) return;
    this.renderer.render(scene, camera);
  }

  setAnimationLoop(callback) {
    this.renderer.setAnimationLoop(callback);
  }

  get info() {
    return this.renderer.info;
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
  }
}

export function webglAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

/* ----------------------------------------------------------------- stage */

export class World {
  constructor({ container, template, slides }) {
    this.container = container;
    this.template = template;
    this.slides = slides;
    this.s = template.stage.worldScale;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(template.stage.fov, 1, 1, 400000);

    this.gl = new WebGLStageRenderer();
    this.gl.domElement.className = 'stage__gl';
    this.container.append(this.gl.domElement);

    this.css = new CSS3DRenderer();
    this.css.domElement.className = 'stage__css';
    this.css.domElement.setAttribute('aria-hidden', 'true');
    this.container.append(this.css.domElement);

    /* Groups are measured here before the renderer ever attaches them: a
       CSS3DObject's element is detached until its first visible frame, so there
       is nowhere else to read its height. */
    this.bench = document.createElement('div');
    this.bench.className = 'bench';
    this.bench.setAttribute('aria-hidden', 'true');
    this.container.append(this.bench);

    this.beats = [];
    this.markers = [];
    this.devices = [];

    this.lookState = { fogFar: template.environment.fog.far, dim: 0 };

    this.#buildEnvironment();
    this.#buildBeats();
    this.#buildDevices();
    this.setSize(container.clientWidth || 1, container.clientHeight || 1);
  }

  /* ----------------------------------------------------------- the air */

  #buildEnvironment() {
    const env = this.template.environment;
    const s = this.s;
    const colour = (value) => new THREE.Color().setStyle(value);

    this.scene.background = colour(env.background);
    this.scene.fog = new THREE.Fog(colour(env.fog.color), env.fog.near * s, env.fog.far * s);
    this.gl.setClearColor(colour(env.background));

    this.ambient = new THREE.AmbientLight(
      colour(env.lights.ambient.color),
      env.lights.ambient.intensity,
    );
    this.key = new THREE.DirectionalLight(colour(env.lights.key.color), env.lights.key.intensity);
    this.rim = new THREE.DirectionalLight(colour(env.lights.rim.color), env.lights.rim.intensity);
    this.scene.add(this.ambient, this.key, this.key.target, this.rim, this.rim.target);
    this.baseIntensity = {
      ambient: env.lights.ambient.intensity,
      key: env.lights.key.intensity,
      rim: env.lights.rim.intensity,
    };

    /* A sparse drift along the whole route. Parallax is what makes travel
       legible when there is nothing else in shot. */
    const count = 1400;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 220 * s;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 150 * s;
      positions[i * 3 + 2] = (Math.random() * -1850 + 120) * s;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: colour(this.template.colors.grain),
      size: 0.05 * s,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    this.dust = new THREE.Points(geometry, material);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
    this.dustMaterial = material;
    this.dustGeometry = geometry;
  }

  /* -------------------------------------------------------- type in space */

  #buildBeats() {
    this.slides.forEach((slide, index) => {
      const stage = stagingFor(slide);
      const beat = {
        index,
        slide,
        stage,
        anchor: new THREE.Vector3(...stage.at).multiplyScalar(this.s),
        groups: [],
        focus: new THREE.Vector3(),
        eye: new THREE.Vector3(),
        quaternion: new THREE.Quaternion(),
        distance: 1,
      };

      for (const spec of stage.groups ?? []) {
        const element = document.createElement('div');
        element.className = `tg${stage.quiet ? ' tg--quiet' : ''}${spec.tone ? ` tg--${spec.tone}` : ''}`;
        element.dataset.beat = String(index);

        /* The distance fade lives on an inner wrapper, never as `opacity` on
           the root: a grouping property drops the element out of the
           preserve-3d context and the browser then paints in DOM order,
           showing far copy straight through near copy. */
        const inner = document.createElement('div');
        inner.className = 'tg__inner';
        for (const name of spec.slots ?? []) {
          const node = slot(slide, name, 'world');
          if (node) inner.append(node);
        }
        element.append(inner);

        const object = new CSS3DObject(element);
        this.scene.add(object);

        beat.groups.push({
          spec,
          object,
          element,
          inner,
          width: (spec.width ?? 11) * this.s,
          height: 0,
          position: new THREE.Vector3(),
        });
      }

      this.beats.push(beat);
    });
  }

  #buildDevices() {
    this.kit = new DeviceKit({
      scene: this.scene,
      template: this.template,
      worldScale: this.s,
      makeMarker: (text) => this.#makeMarker(text),
    });

    /* The corpus is built first and told where the type stands, so no shard
       ever ends up directly behind a line of copy. */
    const clear = [];
    for (const beat of this.beats) {
      for (const group of beat.groups) {
        clear.push([
          beat.anchor.x + (group.spec.at?.[0] ?? 0) * this.s,
          beat.anchor.y + (group.spec.at?.[1] ?? 0) * this.s,
          beat.anchor.z + (group.spec.at?.[2] ?? 0) * this.s,
        ]);
      }
    }
    this.kit.buildField(clear);

    for (const beat of this.beats) {
      const device = this.kit.build(beat.stage.device, beat.stage, beat.slide);
      if (device) {
        device.beat = beat;
        this.devices.push(device);
        beat.device = device;
      }
    }
  }

  #makeMarker(text) {
    const element = document.createElement('div');
    element.className = 'marker mono';
    element.textContent = text;
    const object = new CSS3DObject(element);
    this.scene.add(object);
    const marker = { object, element };
    this.markers.push(marker);
    return marker;
  }

  /* ------------------------------------------------------------- layout */

  /**
   * Measure every group, lay it out, and compute each beat's camera
   * destination from the bounding box of its *type*.
   *
   * Type size is derived from the framing distance, so a beat framed from far
   * back reads at the same apparent size as one framed close: with
   * `font = base x distance / reference`, the on-screen size of a line works out
   * to `em x viewportHeight x constant`, identical for every beat whatever its
   * extent. What varies is the line length, which is what the authored group
   * widths control.
   *
   * The distance that sets the type size is predicted from the *authored*
   * geometry alone — positions, widths, and a fixed allowance per slot — never
   * from the measured heights. Measuring first and sizing from that sends the
   * font and the box chasing each other: bigger type, taller box, longer throw,
   * bigger type, until it pins against whatever clamp is in the way.
   */
  layout(width, height) {
    const s = this.s;
    const aspect = width / Math.max(height, 1);
    const narrow = clamp((980 - width) / 560, 0, 1);
    this.container.classList.toggle('is-narrow', narrow > 0.35);

    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const margin = THREE.MathUtils.lerp(
      this.template.stage.framingMargin,
      this.template.stage.framingMarginNarrow,
      narrow,
    );
    const refDistance = 14 * s;
    const baseFont = 22 * (1 + narrow * 0.5);

    /* On a narrow or portrait stage the authored arrangement cannot hold: the
       beats are composed side by side, and squeezing that into a tall thin
       frame piles the copy on top of itself. Below the threshold every beat
       collapses to one column read top to bottom, sized to the frame it has.
       Legible content beats environmental detail on a phone. */
    const stacked = narrow > 0.55;
    const stackWidth = 11 * s;
    const stackGap = 0.9 * s;
    const stackDistance = (stackWidth / 2 / Math.tan(hFov / 2)) * margin;
    const stackHeight = 2 * stackDistance * Math.tan(vFov / 2) * 0.94;

    const fit = (box) => {
      const size = box.getSize(new THREE.Vector3());
      const fitV = size.y / 2 / Math.tan(vFov / 2);
      const fitH = size.x / 2 / Math.tan(hFov / 2);
      return Math.max(fitV, fitH, 4 * s) * margin + size.z / 2;
    };

    for (const beat of this.beats) {
      /* Stage one: predict the throw from the authored geometry. Each group is
         allowed a fixed vertical share per slot so a column of copy is not
         treated as a zero-height point. No measurement enters this. */
      const predicted = new THREE.Box3();
      for (const group of beat.groups) {
        const at = group.spec.at ?? [0, 0, 0];
        const allowance = (group.spec.slots?.length ?? 1) * 1.6 * s;
        const centre = new THREE.Vector3(
          beat.anchor.x + at[0] * s,
          beat.anchor.y + at[1] * s,
          beat.anchor.z + at[2] * s,
        );
        const halfWidth = group.width / 2;
        predicted.expandByPoint(
          new THREE.Vector3(centre.x - halfWidth, centre.y - allowance, centre.z),
        );
        predicted.expandByPoint(
          new THREE.Vector3(centre.x + halfWidth, centre.y + allowance, centre.z),
        );
      }
      if (predicted.isEmpty()) predicted.expandByPoint(beat.anchor.clone());

      const pull = beat.stage.view?.pull ?? 1;
      let font = Math.max(baseFont * ((fit(predicted) * pull) / refDistance), baseFont * 0.7);

      /* Stacked beats fix the throw first and solve the type size from it, so a
         long beat shrinks to fit its frame instead of running off the bottom.
         The throw is fixed, so there is nothing for the size to chase. */
      if (stacked) {
        const probeFont = 22;
        let total = -stackGap;
        for (const group of beat.groups) {
          group.element.style.width = `${Math.round(stackWidth)}px`;
          group.element.style.fontSize = `${probeFont}px`;
          group.element.style.display = 'block';
          this.bench.append(group.element);
          total += group.element.offsetHeight + stackGap;
          group.element.remove();
        }
        font = clamp((probeFont * stackHeight) / Math.max(total, 1), 9, 46);
      }

      /* Stage two: measure at that size and take the real throw from the box the
         words actually occupy, so nothing is framed out. The type size does not
         change again. */
      for (const group of beat.groups) {
        const shrink = !stacked && narrow > 0.35 && group.width > 13 * s ? 0.78 : 1;
        const w = Math.round(stacked ? stackWidth : group.width * shrink);
        group.element.style.width = `${w}px`;
        group.element.style.fontSize = `${font.toFixed(2)}px`;
        /* CSS3DRenderer writes `display: none` onto the elements of hidden
           objects every frame. A re-layout after the first frame therefore
           measures a display:none element and gets zero height — silently, with
           every anchor collapsing to a point and groups landing on top of each
           other. Force it back before measuring; the renderer will set it again
           from `object.visible` on the next frame. */
        group.element.style.display = 'block';
        this.bench.append(group.element);
        group.height = group.element.offsetHeight;
        group.measuredWidth = w;
      }

      /* Square the type to the viewing axis. A beat approached from 30° off
         centre keystones its own copy badly if the words stay axis-aligned —
         the far edge shrinks to half the near edge and the line ends get hard
         to read. The orientation comes from the authored view direction, which
         is known before the distance is, so there is no ordering problem. */
      const facing = new THREE.Vector3(...(beat.stage.view?.from ?? [0, 0, 1])).normalize();
      const facingMatrix = new THREE.Matrix4().lookAt(facing, new THREE.Vector3(), UP);
      beat.facing = new THREE.Quaternion().setFromRotationMatrix(facingMatrix);

      const box = new THREE.Box3();
      let cursor = 0;
      if (stacked) {
        let total = -stackGap;
        for (const group of beat.groups) total += group.height + stackGap;
        cursor = total / 2;
      }

      for (const group of beat.groups) {
        const centre = stacked
          ? new THREE.Vector3(
              beat.anchor.x,
              beat.anchor.y + cursor - group.height / 2,
              beat.anchor.z,
            )
          : this.#groupCentre(beat, group);
        if (stacked) cursor -= group.height + stackGap;
        group.position.copy(centre);
        group.object.quaternion.copy(beat.facing);
        for (const corner of this.#groupCorners(group, beat.facing)) box.expandByPoint(corner);
      }
      if (box.isEmpty()) box.expandByPoint(beat.anchor.clone());

      const distance = fit(box) * pull;
      box.getCenter(beat.focus);

      for (const group of beat.groups) {
        group.object.position.copy(group.position);
        group.element.remove();
      }

      beat.font = font;
      beat.box = box;

      /* Aim at the words, then drift part-way back toward the object so the
         form stays in shot. Aiming at the composition's centre instead pushes
         the words off-axis and clips their outer edge. */
      /* A stacked beat has no room to share with its object, so the camera aims
         squarely at the column and the object falls outside the frame. */
      const bias = stacked ? 0 : (beat.stage.view?.bias ?? this.template.stage.objectBias);
      beat.target = beat.focus.clone().lerp(beat.anchor, clamp(bias, 0, 0.5));
      const from = new THREE.Vector3(...(beat.stage.view?.from ?? [0, 0, 1])).normalize();

      /* Off-axis aim means the fitted distance no longer guarantees the words
         are in shot, so pull back until the measured projection says they are.
         Three passes; the correction is proportional, so it converges at once. */
      const probe = this.camera.clone();
      let throwDistance = distance;
      for (let pass = 0; pass < 3; pass += 1) {
        beat.eye = beat.focus.clone().addScaledVector(from, throwDistance);
        /* Matrix4.lookAt builds the camera convention (−Z toward the target).
           Object3D.lookAt on a plain probe points +Z and aims backwards. */
        const matrix = new THREE.Matrix4().lookAt(beat.eye, beat.target, UP);
        beat.quaternion = new THREE.Quaternion().setFromRotationMatrix(matrix);

        probe.position.copy(beat.eye);
        probe.quaternion.copy(beat.quaternion);
        probe.updateMatrixWorld(true);
        const worst = this.#worstProjection(beat, probe);
        if (worst <= 1) break;
        throwDistance *= clamp(worst * 1.02, 1.01, 1.6);
      }
      beat.distance = throwDistance;

      beat.via = beat.stage.via ? new THREE.Vector3(...beat.stage.via).multiplyScalar(s) : null;
    }

    this.camera.near = 20;
    this.camera.far = 400000;
    this.camera.updateProjectionMatrix();
  }

  /** A group's four world-space corners, in its own orientation. */
  #groupCorners(group, quaternion) {
    const halfWidth = group.measuredWidth / 2;
    const halfHeight = group.height / 2;
    const corners = [];
    for (const dx of [-halfWidth, halfWidth]) {
      for (const dy of [-halfHeight, halfHeight]) {
        corners.push(new THREE.Vector3(dx, dy, 0).applyQuaternion(quaternion).add(group.position));
      }
    }
    return corners;
  }

  /** How far outside the frame the worst corner of a beat's type lands. */
  #worstProjection(beat, camera) {
    let worst = 0;
    for (const group of beat.groups) {
      for (const corner of this.#groupCorners(group, beat.facing)) {
        const point = corner.clone().project(camera);
        worst = Math.max(worst, Math.abs(point.x), Math.abs(point.y));
      }
    }
    return worst;
  }

  /**
   * Check every beat the way the skill's notes insist: project each group's
   * corners from that beat's camera and confirm they land inside the frame, and
   * confirm no two groups in a beat overlap each other.
   *
   * Both failures look fine in a screenshot until one long line appears, so they
   * are measured rather than eyeballed.
   */
  auditFraming() {
    const camera = this.camera.clone();
    const report = [];

    for (const beat of this.beats) {
      camera.position.copy(beat.eye);
      camera.quaternion.copy(beat.quaternion);
      camera.updateMatrixWorld(true);

      let worstX = 0;
      let worstY = 0;
      for (const group of beat.groups) {
        for (const corner of this.#groupCorners(group, beat.facing)) {
          const point = corner.clone().project(camera);
          worstX = Math.max(worstX, Math.abs(point.x));
          worstY = Math.max(worstY, Math.abs(point.y));
        }
      }

      /* Overlap has to be measured on screen, not in the world. Two groups
         twenty units apart in depth collide perfectly well once perspective has
         pulled them both toward the vanishing point, and copy drawn over copy
         is never acceptable on the beat being read. */
      const rects = beat.groups.map((group) => {
        const points = this.#groupCorners(group, beat.facing).map((corner) =>
          corner.clone().project(camera),
        );
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        return {
          left: Math.min(...xs),
          right: Math.max(...xs),
          bottom: Math.min(...ys),
          top: Math.max(...ys),
        };
      });

      const overlaps = [];
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          const a = rects[i];
          const b = rects[j];
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom);
          /* A hairline of overlap is the natural result of ragged-right copy in
             a measured box; a real collision is a visible share of both. */
          if (overlapX > 0.02 && overlapY > 0.02) {
            overlaps.push([
              beat.groups[i].spec.slots?.join(',') ?? i,
              beat.groups[j].spec.slots?.join(',') ?? j,
            ]);
          }
        }
      }

      report.push({
        id: beat.slide.id,
        font: Number(beat.font.toFixed(1)),
        distance: Number((beat.distance / this.s).toFixed(1)),
        worstX: Number(worstX.toFixed(2)),
        worstY: Number(worstY.toFixed(2)),
        framed: worstX <= 1 && worstY <= 1,
        overlaps,
        /* Characters per line at the base size, as a legibility sanity check. */
        charsPerLine: beat.groups.map((group) =>
          Math.round(group.measuredWidth / (0.55 * beat.font)),
        ),
      });
    }

    return report;
  }

  #groupCentre(beat, group) {
    const s = this.s;
    const at = group.spec.at ?? [0, 0, 0];
    const centre = new THREE.Vector3(
      beat.anchor.x + at[0] * s,
      beat.anchor.y + at[1] * s,
      beat.anchor.z + at[2] * s,
    );
    const anchor = group.spec.anchor ?? 'center';
    if (anchor === 'top') centre.y -= group.height / 2;
    else if (anchor === 'bottom') centre.y += group.height / 2;
    return centre;
  }

  setSize(width, height) {
    this.camera.aspect = width / Math.max(height, 1);
    this.gl.setSize(width, height);
    this.css.setSize(width, height);
    this.layout(width, height);
  }

  /** Where the camera sits, and faces, for beat `index`. */
  destination(index) {
    const beat = this.beats[clamp(index, 0, this.beats.length - 1)];
    return {
      position: beat.eye.clone(),
      quaternion: beat.quaternion.clone(),
      via: beat.via,
      beat,
    };
  }

  /* -------------------------------------------------------------- frame */

  /**
   * Per-frame upkeep. Fade and cull the copy by true camera distance, carry the
   * lights with the camera, ease the fog and the dimmer toward the active
   * beat's settings, and run only the objects near enough to be seen.
   */
  update(delta, { activeIndex = 0, progress = 1, time = 0 } = {}) {
    const active = this.beats[clamp(activeIndex, 0, this.beats.length - 1)];
    const stage = active.stage;
    const s = this.s;

    /* Ease the air rather than cutting it: the corpus resolving into its full
       extent is a fog change, and it should happen while you travel. */
    const ease = clamp(delta * 2.4, 0, 1);
    this.lookState.fogFar = THREE.MathUtils.lerp(
      this.lookState.fogFar,
      stage.fogFar ?? this.template.environment.fog.far,
      ease,
    );
    this.lookState.dim = THREE.MathUtils.lerp(this.lookState.dim, stage.dim ?? 0, ease);

    const fogFar = this.lookState.fogFar * s;
    const dim = this.lookState.dim;
    this.scene.fog.far = fogFar;
    this.scene.fog.near = fogFar * 0.02;

    const lightLevel = 1 - dim * 0.95;
    this.ambient.intensity = this.baseIntensity.ambient * lightLevel;
    this.key.intensity = this.baseIntensity.key * lightLevel;
    this.rim.intensity = this.baseIntensity.rim * lightLevel;
    this.dustMaterial.opacity = 0.3 * (1 - dim * 0.9);
    for (const fadable of this.kit.fadables) {
      fadable.material.opacity = fadable.base * (1 - dim * 0.95);
    }

    const lights = this.template.environment.lights;
    this.key.position
      .copy(active.anchor)
      .add(new THREE.Vector3(...lights.key.offset).multiplyScalar(s));
    this.key.target.position.copy(active.anchor);
    this.rim.position
      .copy(active.anchor)
      .add(new THREE.Vector3(...lights.rim.offset).multiplyScalar(s));
    this.rim.target.position.copy(active.anchor);

    /* Copy: fade by true distance, and cull anything that has got between the
       lens and what it is framing. Index-based falloff cannot express that,
       because the obstruction is usually an immediate neighbour. */
    const camera = this.camera;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const toGroup = new THREE.Vector3();
    /* Content nearer than this is culled. It is mostly the beat just left
       behind, which is close enough to the lens to stay legible however far it
       is faded — and it lands on top of the active heading rather than behind
       it. 0.42 left the roadmap callout ghosting under the next beat's title. */
    const nearLimit = active.distance * 0.72;

    for (const beat of this.beats) {
      const isActive = beat.index === activeIndex;
      for (const group of beat.groups) {
        toGroup.copy(group.position).sub(camera.position);
        const distance = toGroup.length();
        const ahead = toGroup.dot(forward);

        /* Falloff is measured against the active beat's own framing distance,
           not the fog. Copy belonging to another beat has to recede fast or it
           reads straight through the beat in front of it — the CSS3D layer
           composites above WebGL, so no geometry can hide it. What survives the
           falloff is the point: the far half of the roadmap corridor stays
           faintly *present* from the near half — a depth cue, not a second
           column of readable text. It was 0.26, which left the next beat's
           headline and items competing with the active ones at near-equal
           legibility, and read as a rendering fault rather than as distance. */
        let fade = clamp(1 - (distance - active.distance * 1.05) / (active.distance * 1.9), 0, 1);
        if (distance < nearLimit || ahead <= 0) fade = 0;
        if (!isActive) fade *= 0.1;
        if (isActive) fade = Math.max(fade, progress > 0.35 ? 0.95 : fade);

        /* Visibility must go through object.visible: CSS3DRenderer rewrites
           element.style.display on every rendered frame. */
        group.object.visible = fade > 0.03;
        if (group.object.visible) {
          group.element.style.setProperty('--fade', fade.toFixed(3));
          group.element.classList.toggle('is-active', isActive);
          if (group.element.style.fontSize !== `${beat.font.toFixed(2)}px`) {
            group.element.style.fontSize = `${beat.font.toFixed(2)}px`;
          }
        }
      }
    }

    for (const marker of this.markers) {
      const distance = marker.object.position.distanceTo(camera.position);
      marker.object.visible = distance < fogFar * 0.5 && distance > nearLimit;
      if (marker.object.visible) {
        marker.element.style.setProperty('--fade', (1 - dim).toFixed(2));
        marker.element.style.fontSize = `${(active.font * 0.62).toFixed(1)}px`;
      }
    }

    /* Only the objects you could actually see get a frame of CPU. */
    for (const device of this.devices) {
      const near = Math.abs(device.beat.index - activeIndex) <= 1;
      if (!near) continue;
      device.update(time, { delta, activeIndex, progress });
    }

    if (this.dust) {
      this.dust.rotation.y += delta * 0.004;
    }
  }

  render() {
    this.gl.render(this.scene, this.camera);
    this.css.render(this.scene, this.camera);
  }

  setAnimationLoop(callback) {
    this.gl.setAnimationLoop(callback);
  }

  get worldScale() {
    return this.s;
  }

  dispose() {
    this.kit.dispose();
    this.dustGeometry.dispose();
    this.dustMaterial.dispose();
    this.gl.dispose();
    this.gl.domElement.remove();
    this.css.domElement.remove();
  }
}

export { THREE };
export default World;
