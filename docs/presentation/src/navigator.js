/**
 * The slide rail.
 *
 * Semantic buttons carry the navigation; a single WebGL renderer draws every
 * miniature through one scissored pass, so twenty slides cost one context, not
 * twenty. Geometry is shared across items — only the materials are per item,
 * because colour is the thing that animates.
 *
 * Miniatures are grey until an item is hovered, focused or current. The current
 * item is also marked structurally (aria-current, a rule, a weight change), so
 * nothing depends on colour alone.
 */

import { THREE, clamp } from './scene.js';

const SPIN_AXIS = 'y';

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
      thumb.append(cssThumb(slide));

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
    this.camera.position.set(0.55, 0.62, 3.1);
    this.camera.lookAt(0, 0, 0);

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2, 3, 4);
    this.scene.add(key);

    /* One geometry for every block in every miniature. */
    this.box = new THREE.BoxGeometry(1, 1, 1);
    const nav = this.template.navigator;

    for (const item of this.items) {
      const group = new THREE.Group();
      group.visible = false;

      item.baseMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setStyle(nav.inactiveBase),
        roughness: 0.7,
        metalness: 0.05,
      });
      item.markMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setStyle(nav.inactive),
        roughness: 0.55,
        metalness: 0.1,
      });

      const base = new THREE.Mesh(this.box, item.baseMaterial);
      base.scale.set(1.62, 1.0, 0.07);
      group.add(base);

      for (const block of blocksFor(item.slide)) {
        const mesh = new THREE.Mesh(this.box, item.markMaterial);
        mesh.scale.set(block.w, block.h, 0.05);
        mesh.position.set(block.x, block.y, 0.06);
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
    /* Clear the whole canvas, then let each item's render clear its own
       scissored region. Clearing with the scissor still set would only wipe
       whichever rectangle was drawn last. */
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
      item.group.rotation[SPIN_AXIS] = -nav.spin * item.t;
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
    for (const item of this.items) {
      item.baseMaterial?.dispose();
      item.markMaterial?.dispose();
    }
    this.renderer?.dispose();
  }
}

/* --------------------------------------------- miniature block templates */

/** Abstract block layout per slide type. Units are the miniature's own. */
function blocksFor(slide) {
  const row = (y, w, h = 0.07, x = -0.74 + w / 2) => ({ x, y, w, h });
  switch (slide.type) {
    case 'title':
      return [row(0.26, 1.0, 0.13), row(0.04, 0.62), row(-0.12, 0.46), row(-0.34, 0.9, 0.05)];
    case 'section':
    case 'closing':
      return [
        { x: 0, y: 0.06, w: 1.1, h: 0.14 },
        { x: 0, y: -0.16, w: 0.68, h: 0.06 },
      ];
    case 'marker':
      return [
        { x: 0, y: 0.12, w: 0.94, h: 0.12 },
        { x: 0, y: -0.14, w: 0.5, h: 0.05 },
      ];
    case 'agenda':
      return [
        row(0.33, 0.92, 0.1),
        row(0.12, 1.2),
        row(-0.02, 1.1),
        row(-0.16, 1.15),
        row(-0.3, 0.95),
      ];
    case 'content':
      return [row(0.32, 0.9, 0.1), row(0.08, 1.2), row(-0.08, 1.12), row(-0.24, 1.18)];
    case 'split':
      return [
        row(0.33, 0.9, 0.1),
        { x: -0.36, y: -0.06, w: 0.62, h: 0.44 },
        { x: 0.36, y: -0.06, w: 0.62, h: 0.44 },
      ];
    case 'comparison':
      return [
        row(0.33, 0.9, 0.1),
        { x: -0.5, y: -0.06, w: 0.42, h: 0.44 },
        { x: 0, y: -0.06, w: 0.42, h: 0.44 },
        { x: 0.5, y: -0.06, w: 0.42, h: 0.44 },
      ];
    case 'stat':
      return [
        row(0.34, 0.86, 0.09),
        { x: -0.54, y: 0.02, w: 0.3, h: 0.26 },
        { x: -0.18, y: 0.02, w: 0.3, h: 0.26 },
        { x: 0.18, y: 0.02, w: 0.3, h: 0.26 },
        { x: 0.54, y: 0.02, w: 0.3, h: 0.26 },
        row(-0.3, 1.0, 0.05),
      ];
    case 'chart':
      return [
        row(0.34, 0.86, 0.09),
        { x: -0.28, y: 0.1, w: 0.56, h: 0.09 },
        { x: -0.16, y: -0.06, w: 0.8, h: 0.09 },
        { x: 0.0, y: -0.22, w: 1.12, h: 0.09 },
      ];
    case 'roadmap':
      return [
        row(0.36, 0.7, 0.09),
        row(0.18, 1.2, 0.05),
        row(0.07, 1.1, 0.05),
        row(-0.04, 1.16, 0.05),
        row(-0.15, 1.05, 0.05),
        row(-0.26, 1.14, 0.05),
      ];
    default:
      return [row(0.32, 0.9, 0.1), row(0.06, 1.14), row(-0.12, 1.08)];
  }
}

/** The non-WebGL thumbnail: the same abstract layout, drawn as flat SVG. */
function cssThumb(slide) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '-0.9 -0.6 1.8 1.2');
  svg.setAttribute('class', 'rail__thumb-svg');
  svg.setAttribute('aria-hidden', 'true');

  const base = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  base.setAttribute('x', '-0.81');
  base.setAttribute('y', '-0.5');
  base.setAttribute('width', '1.62');
  base.setAttribute('height', '1');
  base.setAttribute('class', 'rail__thumb-base');
  svg.append(base);

  for (const block of blocksFor(slide)) {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', String(block.x - block.w / 2));
    rect.setAttribute('y', String(-block.y - block.h / 2));
    rect.setAttribute('width', String(block.w));
    rect.setAttribute('height', String(block.h));
    rect.setAttribute('class', 'rail__thumb-mark');
    svg.append(rect);
  }
  return svg;
}

export default Navigator;
