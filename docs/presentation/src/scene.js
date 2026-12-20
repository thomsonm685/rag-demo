/**
 * The room.
 *
 * WebGL draws the environment; CSS3DRenderer draws the slide content as real
 * DOM in world space. Both are driven by one shared PerspectiveCamera, which is
 * what makes a single transition move the room and the slides together.
 *
 * World scale note: CSS3DRenderer maps one world unit to one CSS pixel. Template
 * distances are authored at human scale and multiplied by `worldScale` here; a
 * world authored at raw human scale collapses into the perspective origin and
 * renders nothing at all, with no error.
 */

import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';

const UP = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------- renderer adapter */

/**
 * The only place that knows which GPU renderer is in use. Swapping to another
 * backend later means replacing this class, not the presentation logic.
 */
class WebGLStageRenderer {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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

/* --------------------------------------------------------------- the stage */

export class Stage {
  /**
   * @param {object} options
   * @param {HTMLElement} options.container element the stage fills
   * @param {object} options.template active template configuration
   * @param {Array} options.slides slide data
   * @param {(slide:object, index:number) => HTMLElement} options.renderSlide
   */
  constructor({ container, template, slides, renderSlide }) {
    this.container = container;
    this.template = template;
    this.slides = slides;
    this.renderSlide = renderSlide;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 100000);

    this.gl = new WebGLStageRenderer();
    this.gl.domElement.className = 'stage__gl';
    this.container.append(this.gl.domElement);

    this.css = new CSS3DRenderer();
    this.css.domElement.className = 'stage__css';
    this.css.domElement.setAttribute('aria-hidden', 'true');
    this.container.append(this.css.domElement);

    this.panels = [];
    this.disposables = [];

    /* Panels are measured here before the renderer ever attaches them: a
       CSS3DObject's element is detached until its first visible frame, so there
       is nowhere else to measure it. */
    this.measure = document.createElement('div');
    this.measure.className = 'panel-measure';
    this.measure.setAttribute('aria-hidden', 'true');
    this.container.append(this.measure);

    this.layoutValues = {
      panelWidth: 1280,
      panelHeight: 720,
      spacing: 2400,
      frameDistance: 2000,
      fontSize: 29,
    };

    this.#buildEnvironment();
    this.#buildSlides();
    this.setSize(container.clientWidth || 1, container.clientHeight || 1);
  }

  /* ------------------------------------------------------------ geometry */

  get worldScale() {
    return this.template.stage.worldScale;
  }

  #buildEnvironment() {
    const { environment: env, colors } = this.template;
    const s = this.worldScale;
    const colour = (value) => new THREE.Color().setStyle(value);

    this.scene.background = colour(env.background);
    this.scene.fog = new THREE.Fog(colour(env.fog.color), env.fog.near * s, env.fog.far * s);
    this.gl.setClearColor(colour(env.background));

    const corridor = Math.max(this.slides.length, 4);

    const ambient = new THREE.AmbientLight(
      colour(env.lights.ambient.color),
      env.lights.ambient.intensity,
    );
    this.scene.add(ambient);

    this.keyLight = new THREE.DirectionalLight(
      colour(env.lights.key.color),
      env.lights.key.intensity,
    );
    this.rimLight = new THREE.DirectionalLight(
      colour(env.lights.rim.color),
      env.lights.rim.intensity,
    );
    this.scene.add(this.keyLight, this.keyLight.target, this.rimLight, this.rimLight.target);

    /* Floor: one plane, plus a line grid for a sense of travel. */
    if (env.floor.enabled) {
      const floorGeo = new THREE.PlaneGeometry(env.ribs.spread * 4 * s, corridor * 60 * s);
      const floorMat = new THREE.MeshStandardMaterial({
        color: colour(colors.floor),
        roughness: 1,
        metalness: 0,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -env.floor.drop * s;
      this.scene.add(floor);
      this.disposables.push(floorGeo, floorMat);

      const grid = this.#buildGrid(corridor, env, colors, -env.floor.drop * s, env.floor.opacity);
      this.scene.add(grid.object);
      this.disposables.push(grid.geometry, grid.material);
    }

    if (env.ceiling?.enabled) {
      const grid = this.#buildGrid(
        corridor,
        env,
        colors,
        env.ceiling.rise * s,
        env.floor.opacity * 0.5,
      );
      this.scene.add(grid.object);
      this.disposables.push(grid.geometry, grid.material);
    }

    /* Ribs: thin pilasters marking each bay. Geometry and material are shared. */
    if (env.ribs.enabled) {
      const ribGeo = new THREE.BoxGeometry(
        env.ribs.thickness * s,
        env.ribs.height * s,
        env.ribs.thickness * s,
      );
      const ribMat = new THREE.MeshStandardMaterial({
        color: colour(colors.rib),
        roughness: 0.85,
        metalness: 0.05,
      });
      this.ribGeometry = ribGeo;
      this.ribMaterial = ribMat;
      this.ribs = new THREE.Group();
      this.scene.add(this.ribs);
      this.disposables.push(ribGeo, ribMat);
      for (let i = 0; i < corridor * env.ribs.perBay; i += 1) {
        const rib = new THREE.Mesh(ribGeo, ribMat);
        this.ribs.add(rib);
      }
    }

    /* Particles: a slow, almost-still dust field. Motion, not spectacle. */
    if (env.particles.enabled && env.particles.count > 0) {
      const count = env.particles.count;
      const positions = new Float32Array(count * 3);
      const spread = env.particles.spread * s;
      for (let i = 0; i < count; i += 1) {
        positions[i * 3] = (Math.random() - 0.5) * spread;
        positions[i * 3 + 1] = (Math.random() - 0.5) * spread * 0.5;
        positions[i * 3 + 2] = (Math.random() - 0.5) * spread * 2.4;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: colour(colors.particle),
        size: env.particles.size * s,
        sizeAttenuation: true,
        transparent: true,
        opacity: env.particles.opacity,
        depthWrite: false,
      });
      this.particles = new THREE.Points(geo, mat);
      this.particles.frustumCulled = false;
      this.scene.add(this.particles);
      this.disposables.push(geo, mat);
    }
  }

  #buildGrid(corridor, env, colors, y, opacity) {
    const s = this.worldScale;
    const halfWidth = env.ribs.spread * 1.6 * s;
    const step = env.floor.gridStep * s;
    const depth = corridor * 26 * s;
    const points = [];
    for (let z = -depth; z <= depth * 0.2; z += step) {
      points.push(-halfWidth, y, z, halfWidth, y, z);
    }
    for (let x = -halfWidth; x <= halfWidth; x += step) {
      points.push(x, y, -depth, x, y, depth * 0.2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const material = new THREE.LineBasicMaterial({
      color: new THREE.Color().setStyle(colors.borderStrong),
      transparent: true,
      opacity,
    });
    const object = new THREE.LineSegments(geometry, material);
    object.frustumCulled = false;
    return { object, geometry, material };
  }

  #buildSlides() {
    const colour = (value) => new THREE.Color().setStyle(value);
    this.slideGroup = new THREE.Group();
    this.scene.add(this.slideGroup);

    this.frameGeometry = new THREE.PlaneGeometry(1, 1);
    this.backingMaterial = new THREE.MeshStandardMaterial({
      color: colour(this.template.colors.surface),
      roughness: 1,
      metalness: 0,
    });
    this.disposables.push(this.frameGeometry, this.backingMaterial);

    this.slides.forEach((slide, index) => {
      const element = document.createElement('div');
      element.className = `panel${slide.quiet ? ' panel--quiet' : ''}`;
      element.dataset.index = String(index);

      /* The distance fade lives on an inner wrapper and on a colour-mix, never
         as `opacity` on the panel itself: a grouping property flattens the
         element out of the preserve-3d context, and the browser then paints the
         panels in DOM order — a distant slide straight through a near one. */
      const inner = document.createElement('div');
      inner.className = 'panel__inner';
      inner.append(this.renderSlide(slide, index));
      element.append(inner);

      const object = new CSS3DObject(element);
      this.slideGroup.add(object);

      /* The lit alcove behind the panel: a backing plane and a thin frame. */
      const backing = new THREE.Mesh(this.frameGeometry, this.backingMaterial);
      const frameMaterial = new THREE.LineBasicMaterial({
        color: colour(this.template.colors.border),
        transparent: true,
        opacity: 0.9,
      });
      const frameGeometry = new THREE.BufferGeometry();
      const frame = new THREE.LineSegments(frameGeometry, frameMaterial);
      this.scene.add(backing, frame);
      this.disposables.push(frameGeometry, frameMaterial);

      this.panels.push({
        slide,
        index,
        object,
        element,
        backing,
        frame,
        frameMaterial,
        position: new THREE.Vector3(),
      });
    });
  }

  /* -------------------------------------------------------------- layout */

  /**
   * Re-proportion panels, framing distance and the corridor for the current
   * viewport. Called on resize; it never rebuilds the scene, because rebuilding
   * drops the camera state mid-presentation.
   */
  layout(width, height) {
    const stage = this.template.stage;
    const s = this.worldScale;
    const viewAspect = width / Math.max(height, 1);

    const panelAspect = clamp(viewAspect * 0.94, stage.aspectPortrait, stage.aspectLandscape);
    const panelWidth = stage.panelWidth * s;
    const panelHeight = panelWidth / panelAspect;

    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * viewAspect);
    const fitV = panelHeight / 2 / Math.tan(vFov / 2);
    const fitH = panelWidth / 2 / Math.tan(hFov / 2);
    const frameDistance = Math.max(fitV, fitH) * stage.framingMargin;

    /* Spacing must exceed the framing distance, or an earlier slide ends up
       between the lens and its target. Culling is a guard, not the fix. */
    const spacing = Math.max(frameDistance * stage.spacingFactor, panelWidth * 1.5);

    const narrow = clamp((900 - width) / 520, 0, 1);
    const fontSize = panelWidth / (44 - 9 * narrow);

    this.layoutValues = { panelWidth, panelHeight, spacing, frameDistance, fontSize, narrow };
    this.container.classList.toggle('is-narrow', narrow > 0.3);

    this.panels.forEach((panel, index) => {
      panel.element.style.width = `${Math.round(panelWidth)}px`;
      panel.element.style.height = `${Math.round(panelHeight)}px`;
      this.#fitToPanel(panel, fontSize);

      const z = -index * spacing;
      const x = Math.sin(index * 0.8) * stage.lateralSway * s;
      const y = Math.sin(index * 0.55) * stage.verticalSway * s;
      const yaw = -Math.sin(index * 0.8) * stage.panelYaw;

      panel.object.position.set(x, y, z);
      panel.object.rotation.set(0, yaw, 0);
      panel.position.set(x, y, z);
      panel.normal = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      panel.cameraPosition = panel.position.clone().addScaledVector(panel.normal, frameDistance);

      const bayW = panelWidth * 1.14;
      const bayH = panelHeight * 1.2;
      panel.backing.position.copy(panel.position).addScaledVector(panel.normal, -6);
      panel.backing.rotation.set(0, yaw, 0);
      panel.backing.scale.set(bayW, bayH, 1);

      const half = [bayW / 2, bayH / 2];
      const corners = [
        [-half[0], -half[1]],
        [half[0], -half[1]],
        [half[0], half[1]],
        [-half[0], half[1]],
      ];
      const segments = [];
      for (let i = 0; i < 4; i += 1) {
        const a = corners[i];
        const b = corners[(i + 1) % 4];
        segments.push(a[0], a[1], 0, b[0], b[1], 0);
      }
      panel.frame.geometry.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3));
      panel.frame.geometry.computeBoundingSphere();
      panel.frame.position.copy(panel.position).addScaledVector(panel.normal, -2);
      panel.frame.rotation.set(0, yaw, 0);
    });

    /* Ribs flank each bay. */
    const env = this.template.environment;
    if (this.ribs) {
      const spreadX = env.ribs.spread * s;
      this.ribs.children.forEach((rib, i) => {
        const bay = Math.floor(i / env.ribs.perBay);
        const side = i % env.ribs.perBay === 0 ? -1 : 1;
        rib.position.set(
          side * spreadX,
          (env.ribs.height / 2 - env.floor.drop) * s,
          -bay * spacing - spacing * 0.5,
        );
      });
    }

    this.camera.near = Math.max(frameDistance * 0.02, 1);
    this.camera.far = spacing * (this.panels.length + 4);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Size a slide's type so its content actually fits its panel.
   *
   * A flat font size that suits ten slides overflows the densest one, and
   * overflow is lost silently behind the panel's clip. Measure instead: set the
   * base size, read the content height, scale down until it fits, with a floor
   * so nothing shrinks past readable.
   */
  #fitToPanel(panel, baseSize) {
    const element = panel.element;
    const parent = element.parentNode;
    const previousDisplay = element.style.display;

    this.measure.append(element);
    element.style.display = 'block';

    const slide = element.querySelector('.slide');
    /* Measure the body as well as the slide: content that overruns a flex child
       does not always reach the ancestor's scroll height, and it is the body
       that holds the dense compositions. Both axes — a row of long figures
       overruns sideways without ever being a line taller than the panel. */
    const boxes = [slide, ...element.querySelectorAll('.slide__body')];
    const fits = (size) => {
      element.style.fontSize = `${size.toFixed(2)}px`;
      return boxes.every(
        (box) => box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1,
      );
    };

    let size = baseSize;
    if (!fits(baseSize)) {
      /* Binary search for the largest size that fits, so a dense slide shrinks
         by the amount it actually needs rather than a guessed step. */
      let low = baseSize * 0.72;
      let high = baseSize;
      for (let pass = 0; pass < 7; pass += 1) {
        const middle = (low + high) / 2;
        if (fits(middle)) low = middle;
        else high = middle;
      }
      size = low;
      element.style.fontSize = `${size.toFixed(2)}px`;
    }

    panel.fitted = size;
    element.style.display = previousDisplay;
    if (parent) parent.append(element);
    else element.remove();
  }

  setSize(width, height) {
    this.camera.aspect = width / Math.max(height, 1);
    this.gl.setSize(width, height);
    this.css.setSize(width, height);
    this.layout(width, height);
  }

  /** Where the camera should sit, and face, to frame slide `index`. */
  destination(index) {
    const panel = this.panels[clamp(index, 0, this.panels.length - 1)];
    const position = panel.cameraPosition.clone();

    /* Matrix4.lookAt builds the camera convention (−Z toward the target).
       Object3D.lookAt on a plain probe points +Z and silently aims backwards. */
    const matrix = new THREE.Matrix4().lookAt(position, panel.position, UP);
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(matrix);
    return { position, quaternion, panel };
  }

  /**
   * Per-frame upkeep: fade and cull panels by true camera distance, move the
   * lights with the camera, and drift the dust.
   */
  update(delta, { activeIndex = 0, progress = 1 } = {}) {
    const { frameDistance } = this.layoutValues;
    const camera = this.camera;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const toPanel = new THREE.Vector3();
    const fogFar = this.scene.fog ? this.scene.fog.far : Infinity;

    for (const panel of this.panels) {
      toPanel.copy(panel.position).sub(camera.position);
      const distance = toPanel.length();
      const ahead = toPanel.dot(forward);

      /* Anything measurably nearer the lens than the active framing distance is
         in the way, whatever its index — the obstruction is usually a neighbour. */
      const tooClose = distance < frameDistance * 0.62;
      const behind = ahead <= 0;
      const tooFar = distance > fogFar * 0.98;
      const visible = !tooClose && !behind && !tooFar;

      /* Visibility must go through object.visible: CSS3DRenderer rewrites
         element.style.display on every rendered frame. */
      panel.object.visible = visible;
      panel.backing.visible = visible;
      panel.frame.visible = visible;

      if (visible) {
        const fade = clamp(
          1 - (distance - frameDistance * 1.15) / (fogFar * 0.7 - frameDistance),
          0.06,
          1,
        );
        const near = clamp((distance - frameDistance * 0.62) / (frameDistance * 0.45), 0, 1);
        const opacity = fade * near;
        panel.element.style.setProperty('--fade', opacity.toFixed(3));
        panel.element.classList.toggle('is-active', panel.index === activeIndex && progress > 0.6);
        panel.frameMaterial.opacity = opacity * (panel.index === activeIndex ? 0.95 : 0.5);
        panel.frameMaterial.color.setStyle(
          panel.index === activeIndex
            ? this.template.colors.borderStrong
            : this.template.colors.border,
        );
      }
    }

    const active = this.panels[clamp(activeIndex, 0, this.panels.length - 1)];
    const lights = this.template.environment.lights;
    const s = this.worldScale;
    this.keyLight.position
      .copy(active.position)
      .add(new THREE.Vector3(...lights.key.offset).multiplyScalar(s));
    this.keyLight.target.position.copy(active.position);
    this.rimLight.position
      .copy(active.position)
      .add(new THREE.Vector3(...lights.rim.offset).multiplyScalar(s));
    this.rimLight.target.position.copy(active.position);

    if (this.particles) {
      this.particles.position.z = camera.position.z;
      this.particles.position.y = camera.position.y * 0.5;
      this.particles.rotation.y += delta * 0.008;
    }
  }

  render() {
    this.gl.render(this.scene, this.camera);
    this.css.render(this.scene, this.camera);
  }

  /** The frame driver lives behind the adapter, like every other GPU concern. */
  setAnimationLoop(callback) {
    this.gl.setAnimationLoop(callback);
  }

  dispose() {
    for (const item of this.disposables) item.dispose?.();
    this.gl.dispose();
    this.gl.domElement.remove();
    this.css.domElement.remove();
  }
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export { THREE };
