/**
 * The beat rail.
 *
 * Semantic buttons carry the navigation; a single WebGL renderer draws every
 * miniature through one scissored pass, so twenty beats cost one context, not
 * twenty. Geometry is shared across items — only the materials are per item,
 * because colour is the thing that animates.
 *
 * A miniature is an abstraction of the beat's *object*, not of a slide layout:
 * the corpus is a bank, the roadmap a line of posts, depth control a set of
 * rings. Every one of them stands on the same floor line, so the rail reads as
 * a plan of the plain rather than as a set of unrelated icons. Items are grey
 * until hovered, focused or current; the current item is also marked
 * structurally, so nothing depends on colour alone.
 */

import { THREE, clamp } from './world.js';
import { stagingFor } from './staging.js';

export class Navigator {
  constructor({ mount, slides, template, onSelect }) {
    this.mount = mount;
    this.slides = slides;
    this.template = template;
    this.onSelect = onSelect;
    this.items = [];
    this.activeIndex = 0;
    this.dirty = true;

    this.#buildDom();
    this.#buildScene();
    this.#observe();
  }

  /* ------------------------------------------------------------------ DOM */

  #buildDom() {
    this.scroller = document.createElement('div');
    this.scroller.className = 'rail__scroller';
    this.scroller.setAttribute('data-no-wheel-nav', '');

    this.list = document.createElement('ol');
    this.list.className = 'rail__list';

    let currentSection = null;
    this.slides.forEach((slide, index) => {
      if (slide.section && slide.section !== currentSection) {
        currentSection = slide.section;
        const heading = document.createElement('li');
        heading.className = 'rail__section';
        heading.setAttribute('aria-hidden', 'true');
        heading.textContent = currentSection;
        this.list.append(heading);
      }

      const li = document.createElement('li');
      li.className = 'rail__item';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rail__button';
      button.dataset.index = String(index);
      button.setAttribute(
        'aria-label',
        `Go to slide ${index + 1}: ${slide.title ?? slide.eyebrow ?? slide.id}`,
      );

      const thumb = document.createElement('span');
      thumb.className = 'rail__thumb';
      thumb.append(flatThumb(slide));

      const number = document.createElement('span');
      number.className = 'rail__number mono';
      number.textContent = String(index + 1).padStart(2, '0');

      const label = document.createElement('span');
      label.className = 'rail__label';
      label.textContent = slide.title ?? slide.eyebrow ?? slide.id;

      button.append(thumb, number, label);
      li.append(button);
      this.list.append(li);

      const item = { slide, index, button, thumb, t: 0, target: 0, group: null };
      this.items.push(item);

      button.addEventListener('click', () => this.onSelect(index));
      button.addEventListener('pointerenter', () => this.#setTarget(item, 1));
      button.addEventListener('pointerleave', () =>
        this.#setTarget(item, item.index === this.activeIndex ? 1 : 0),
      );
      button.addEventListener('focus', () => this.#setTarget(item, 1));
      button.addEventListener('blur', () =>
        this.#setTarget(item, item.index === this.activeIndex ? 1 : 0),
      );
    });

    this.scroller.append(this.list);
    this.mount.append(this.scroller);
    this.scroller.addEventListener('scroll', () => {
      this.dirty = true;
    });
  }

  /* ---------------------------------------------------------- miniatures */

  #buildScene() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'rail__canvas';
    this.canvas.setAttribute('aria-hidden', 'true');

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: true,
      });
    } catch {
      this.renderer = null;
    }
    if (!this.renderer) {
      this.mount.classList.add('rail--no-webgl');
      return;
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setScissorTest(true);
    this.mount.prepend(this.canvas);
    this.mount.classList.add('rail--webgl');

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
    this.camera.position.set(0.6, 0.55, 3.2);
    this.camera.lookAt(0, 0, 0);

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(2, 3, 4);
    this.scene.add(key);

    /* Two shared geometries cover every miniature in the deck. */
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.ring = new THREE.TorusGeometry(1, 0.045, 5, 36);
    const nav = this.template.navigator;

    for (const item of this.items) {
      const group = new THREE.Group();
      group.visible = false;

      item.markMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setStyle(nav.inactive),
        roughness: 0.5,
        metalness: 0.1,
      });
      item.baseMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setStyle(nav.inactiveBase),
        roughness: 0.75,
        metalness: 0.05,
      });

      for (const part of formFor(item.slide)) {
        const geometry = part.shape === 'ring' ? this.ring : this.box;
        const mesh = new THREE.Mesh(geometry, part.faint ? item.baseMaterial : item.markMaterial);
        mesh.scale.set(part.s?.[0] ?? 0.1, part.s?.[1] ?? 0.1, part.s?.[2] ?? 0.1);
        mesh.position.set(part.p?.[0] ?? 0, part.p?.[1] ?? 0, part.p?.[2] ?? 0);
        if (part.r) mesh.rotation.set(part.r[0], part.r[1], part.r[2]);
        group.add(mesh);
      }

      item.group = group;
      this.scene.add(group);
    }

    this.colourInactive = new THREE.Color().setStyle(nav.inactive);
    this.colourActive = new THREE.Color().setStyle(nav.active);
    this.colourBaseInactive = new THREE.Color().setStyle(nav.inactiveBase);
    this.colourBaseActive = new THREE.Color().setStyle(nav.activeBase);
  }

  #observe() {
    const rearm = () => {
      this.dirty = true;
    };
    window.addEventListener('resize', rearm);
    window.addEventListener('scroll', rearm, { passive: true });
  }

  #setTarget(item, value) {
    item.target = value;
    this.dirty = true;
  }

  /* -------------------------------------------------------------- public */

  setActive(index) {
    this.activeIndex = index;
    for (const item of this.items) {
      const active = item.index === index;
      item.button.classList.toggle('is-active', active);
      item.button.setAttribute('aria-current', active ? 'true' : 'false');
      if (!item.button.matches(':hover, :focus-visible')) item.target = active ? 1 : 0;
    }
    this.dirty = true;

    const button = this.items[index]?.button;
    if (button) {
      const box = button.getBoundingClientRect();
      const frame = this.scroller.getBoundingClientRect();
      if (
        box.top < frame.top + 8 ||
        box.bottom > frame.bottom - 8 ||
        box.left < frame.left ||
        box.right > frame.right
      ) {
        button.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    }
  }

  /** Called from the main loop. Renders only while something is still moving. */
  update(delta) {
    if (!this.renderer) return;

    let moving = false;
    for (const item of this.items) {
      const next = item.t + (item.target - item.t) * clamp(delta * 9, 0, 1);
      if (Math.abs(next - item.t) > 0.0008) moving = true;
      item.t = Math.abs(item.target - next) < 0.0008 ? item.target : next;
    }
    if (!moving && !this.dirty) return;
    this.dirty = moving;

    const frame = this.mount.getBoundingClientRect();
    const width = Math.max(1, Math.round(frame.width));
    const height = Math.max(1, Math.round(frame.height));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.renderer.setSize(width, height, false);
    }
    /* Clear the whole canvas first: clearing with the scissor still set would
       only wipe whichever rectangle was drawn last. */
    this.renderer.setScissorTest(false);
    this.renderer.clear(true, true, true);
    this.renderer.setScissorTest(true);

    const nav = this.template.navigator;

    for (const item of this.items) {
      const rect = item.thumb.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      if (rect.bottom < frame.top - 8 || rect.top > frame.bottom + 8) continue;
      if (rect.right < frame.left - 8 || rect.left > frame.right + 8) continue;

      const x = Math.round(rect.left - frame.left);
      const y = Math.round(frame.bottom - rect.bottom);
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);

      item.markMaterial.color.copy(this.colourInactive).lerp(this.colourActive, item.t);
      item.baseMaterial.color.copy(this.colourBaseInactive).lerp(this.colourBaseActive, item.t);

      item.group.visible = true;
      item.group.rotation.y = -nav.spin * item.t;
      item.group.position.y = nav.lift * item.t;

      this.renderer.setViewport(x, y, w, h);
      this.renderer.setScissor(x, y, w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);

      item.group.visible = false;
    }
  }

  dispose() {
    this.box?.dispose();
    this.ring?.dispose();
    for (const item of this.items) {
      item.baseMaterial?.dispose();
      item.markMaterial?.dispose();
    }
    this.renderer?.dispose();
  }
}

/* ------------------------------------------ miniature form per device */

/* Every miniature in this cut stands on the same line: the floor sits at
   y = -0.42, and the object rises off it. Reading down the rail should feel
   like reading a plan of the plain, not a set of unrelated icons. */
const FLOOR = -0.42;
const floorLine = (half = 0.85, faint = true) => ({
  p: [0, FLOOR, 0],
  s: [half * 2, 0.015, 0.015],
  faint,
});

/** A stable scatter for the corpus miniature: a bank standing on the floor. */
function bank(count, seed) {
  let s = seed;
  const parts = [];
  for (let i = 0; i < count; i += 1) {
    const r = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    parts.push({
      p: [(r() - 0.5) * 1.7, FLOOR + 0.04 + Math.pow(r(), 1.5) * 0.74, (r() - 0.5) * 0.9],
      s: [0.055, 0.075, 0.012],
      faint: i % 4 !== 0,
    });
  }
  return parts;
}

/** The abstract form of a beat's object. Units are the miniature's own. */
function formFor(slide) {
  const stage = stagingFor(slide);
  switch (stage.device) {
    case 'clearing':
      return stage.quiet
        ? [floorLine(0.55, true)]
        : [floorLine(), { p: [0, FLOOR, 0], s: [0.3, 0.02, 0.02] }];
    case 'monument':
      return [
        floorLine(),
        { p: [0.34, FLOOR + 0.42, 0], s: [0.16, 0.84, 0.1] },
        { p: [0.27, FLOOR + 0.42, 0], s: [0.025, 0.84, 0.025] },
      ];
    case 'markers':
      return [
        floorLine(),
        ...[0, 1, 2, 3, 4].map((i) => ({
          p: [-0.52 + i * 0.26, FLOOR + (0.52 - i * 0.09) / 2, -i * 0.08],
          s: [0.03, 0.52 - i * 0.09, 0.03],
          faint: i > 1,
        })),
      ];
    case 'ridge':
      return [floorLine()].concat(bank(30, 1337));
    case 'threads':
      return [
        floorLine(),
        ...bank(14, 55).map((part) => ({ ...part, p: [part.p[0] * 0.5 - 0.42, part.p[1], 0] })),
        { p: [0.3, FLOOR + 0.03, 0], s: [0.5, 0.025, 0.025] },
        ...[0, 1, 2].map((i) => ({
          p: [-0.05 - i * 0.1, FLOOR + 0.12 + i * 0.1, 0],
          s: [0.62, 0.012, 0.012],
          faint: true,
        })),
      ];
    case 'beacons':
      return [
        floorLine(),
        ...[-0.48, -0.16, 0.16, 0.48].map((x) => ({
          p: [x, FLOOR + 0.45, 0],
          s: [0.028, 0.9, 0.028],
        })),
      ];
    case 'posts':
      return [
        floorLine(),
        ...[0, 1, 2, 3, 4, 5].map((i) => ({
          p: [-0.6 + i * 0.25, FLOOR + 0.16, -i * 0.1],
          s: [0.03, 0.32, 0.03],
          faint: stage.first ? i < 3 : i > 2,
        })),
      ];
    case 'overlook':
      return [
        floorLine(),
        { p: [0, FLOOR - 0.12, 0], s: [1.3, 0.015, 0.015], faint: true },
        { p: [0, FLOOR + 0.62, 0], s: [0.12, 0.12, 0.12] },
      ];
    case 'volumes':
      return [
        floorLine(),
        { p: [-0.62, FLOOR + 0.24, 0], s: [0.42, 0.42, 0.42], faint: stage.mode !== 'stores' },
        { p: [0, FLOOR + 0.24, 0], s: [0.42, 0.42, 0.42] },
        { p: [0.62, FLOOR + 0.24, 0], s: [0.42, 0.42, 0.42], faint: true },
        { p: [0, FLOOR + 0.24, 0], s: [1.7, 0.025, 0.025] },
      ];
    case 'edge':
      return [
        floorLine(),
        { p: [0, FLOOR + 0.4, 0], s: [0.02, 0.8, 0.8] },
        { p: [-0.55, FLOOR + 0.24, 0], s: [0.4, 0.4, 0.4], faint: true },
        { p: [0.55, FLOOR + 0.24, 0], s: [0.4, 0.4, 0.4], faint: true },
        { p: [0.1, FLOOR + 0.24, 0], s: [0.22, 0.07, 0.07] },
      ];
    case 'swap':
      return [
        floorLine(),
        { p: [0, FLOOR + 0.13, 0], s: [0.95, 0.22, 0.4], faint: true },
        { p: [0, FLOOR + 0.42, 0], s: [0.5, 0.22, 0.35] },
        { p: [0, FLOOR + 0.84, 0], s: [0.5, 0.22, 0.35], faint: true },
      ];
    case 'shells':
      return [
        floorLine(),
        { p: [0, FLOOR + 0.34, 0], s: [0.1, 0.1, 0.1] },
        { shape: 'ring', p: [0, FLOOR + 0.34, 0], s: [0.26, 0.26, 0.26], r: [Math.PI / 2, 0, 0] },
        {
          shape: 'ring',
          p: [0, FLOOR + 0.34, 0],
          s: [0.5, 0.5, 0.5],
          r: [Math.PI / 2, 0, 0],
          faint: true,
        },
        {
          shape: 'ring',
          p: [0, FLOOR + 0.34, 0],
          s: [0.74, 0.74, 0.74],
          r: [Math.PI / 2, 0, 0],
          faint: true,
        },
      ];
    case 'stream':
      return [
        floorLine(),
        ...Array.from({ length: 12 }, (_, i) => ({
          p: [-0.66 + i * 0.12, FLOOR + 0.62, 0],
          s: [0.035, 0.16, 0.035],
          faint: i > 7,
        })),
        { p: [-0.2, FLOOR + 0.08, -0.2], s: [0.7, 0.12, 0.3], faint: true },
      ];
    case 'gauge':
      return [
        floorLine(),
        { p: [-0.55, FLOOR + 0.26, 0], s: [0.46, 0.46, 0.46], faint: true },
        { p: [0.35, FLOOR + 0.26, 0], s: [0.9, 0.02, 0.02], faint: true },
        { p: [0.3, FLOOR + 0.26, 0], s: [0.1, 0.22, 0.02] },
      ];
    default:
      return [floorLine(), { p: [0, FLOOR + 0.2, 0], s: [0.6, 0.05, 0.05] }];
  }
}

/** The non-WebGL thumbnail: the same form, flattened to SVG. */
function flatThumb(slide) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-0.95 -0.62 1.9 1.24');
  svg.setAttribute('class', 'rail__thumb-svg');
  svg.setAttribute('aria-hidden', 'true');
  /* The mark classes set a stroke, and SVG's default stroke-width of 1 is one
     *user unit* — in a viewBox 1.9 units wide that paints every shape as a
     solid block. Only visible in the no-WebGL fallback, where this drawing is
     the thumbnail. */
  svg.setAttribute('stroke-width', '0.016');

  for (const part of formFor(slide)) {
    const node = document.createElementNS(
      'http://www.w3.org/2000/svg',
      part.shape === 'ring' ? 'circle' : 'rect',
    );
    const [x, y] = [part.p?.[0] ?? 0, part.p?.[1] ?? 0];
    if (part.shape === 'ring') {
      node.setAttribute('cx', String(x));
      node.setAttribute('cy', String(-y));
      node.setAttribute('r', String(part.s?.[0] ?? 0.2));
      node.setAttribute('fill', 'none');
      node.setAttribute('stroke-width', '0.02');
    } else {
      node.setAttribute('x', String(x - (part.s?.[0] ?? 0.1) / 2));
      node.setAttribute('y', String(-y - (part.s?.[1] ?? 0.1) / 2));
      node.setAttribute('width', String(part.s?.[0] ?? 0.1));
      node.setAttribute('height', String(part.s?.[1] ?? 0.1));
    }
    node.setAttribute('class', part.faint ? 'rail__thumb-faint' : 'rail__thumb-mark');
    svg.append(node);
  }
  return svg;
}

export default Navigator;
