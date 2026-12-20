/**
 * Presentation engine.
 *
 * Owns slide state, every navigation input, and the camera transition. It knows
 * nothing about how a slide looks and nothing about Three.js beyond the Stage
 * interface it is handed.
 *
 * Selecting a slide updates state immediately; the camera catches up. A request
 * made mid-flight retargets from the current interpolated transform rather than
 * snapping back.
 */

import { THREE, clamp } from './scene.js';

const EASING = {
  quintInOut: (t) => (t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2),
  cubicInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};

export class Engine {
  constructor({ stage, slides, template, onChange }) {
    this.stage = stage;
    this.slides = slides;
    this.template = template;
    this.onChange = onChange ?? (() => {});

    this.index = 0;
    this.progress = 1;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.transition = null;
    this.timer = new THREE.Timer();
    this.paused = document.hidden;

    this.#placeCamera(0);
    this.#bindInput();

    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => {
      this.reducedMotion = event.matches;
    });
    document.addEventListener('visibilitychange', () => {
      this.paused = document.hidden;
    });
  }

  /* ---------------------------------------------------------- navigation */

  get count() {
    return this.slides.length;
  }

  get slide() {
    return this.slides[this.index];
  }

  goTo(index, { immediate = false } = {}) {
    const target = clamp(Math.round(index), 0, this.count - 1);
    const changed = target !== this.index;
    this.index = target;

    const destination = this.stage.destination(target);

    if (immediate || this.reducedMotion) {
      this.transition = null;
      this.stage.camera.position.copy(destination.position);
      this.stage.camera.quaternion.copy(destination.quaternion);
      this.progress = 1;
    } else {
      const from = {
        position: this.stage.camera.position.clone(),
        quaternion: this.stage.camera.quaternion.clone(),
      };
      const travel = from.position.distanceTo(destination.position);
      const spacing = Math.max(this.stage.layoutValues.spacing, 1);
      const hops = clamp(travel / spacing, 0.35, 4);
      const { duration, minDuration } = this.template.transitions;
      /* Rapid navigation shortens the trip; a long jump does not take four
         times as long as a single step. */
      const span = clamp(
        duration * (0.55 + 0.35 * Math.log2(1 + hops)),
        minDuration,
        duration * 1.45,
      );

      this.transition = {
        from,
        to: destination,
        start: performance.now(),
        duration: span,
        lift: this.template.transitions.arcLift * this.stage.worldScale * clamp(hops, 0, 2),
      };
      this.progress = 0;
    }

    this.needsRender = true;
    if (changed || immediate) this.onChange(this.index, this.slide, changed);
    return this.index;
  }

  next() {
    if (this.index < this.count - 1) this.goTo(this.index + 1);
  }

  previous() {
    if (this.index > 0) this.goTo(this.index - 1);
  }

  first() {
    this.goTo(0);
  }

  last() {
    this.goTo(this.count - 1);
  }

  #placeCamera(index) {
    const destination = this.stage.destination(index);
    this.stage.camera.position.copy(destination.position);
    this.stage.camera.quaternion.copy(destination.quaternion);
  }

  /** Re-frame after a resize without losing the current position. */
  reframe() {
    if (this.transition) {
      this.transition.to = this.stage.destination(this.index);
    } else {
      this.#placeCamera(this.index);
    }
    this.needsRender = true;
  }

  /* ---------------------------------------------------------------- loop */

  start() {
    this.stage.setAnimationLoop((timestamp) => this.tick(timestamp));
  }

  stop() {
    this.stage.setAnimationLoop(null);
  }

  tick(timestamp) {
    if (this.paused) return;
    this.timer.update(timestamp);
    const delta = Math.min(this.timer.getDelta(), 0.1);

    if (this.transition) {
      const { from, to, start, duration, lift } = this.transition;
      const raw = clamp((performance.now() - start) / duration, 0, 1);
      const t = (EASING[this.template.transitions.easing] ?? EASING.cubicInOut)(raw);

      this.stage.camera.position.lerpVectors(from.position, to.position, t);
      this.stage.camera.position.y += Math.sin(Math.PI * t) * lift;
      this.stage.camera.quaternion.slerpQuaternions(from.quaternion, to.quaternion, t);

      this.progress = t;
      if (raw >= 1) {
        this.transition = null;
        this.progress = 1;
        this.stage.camera.position.copy(to.position);
        this.stage.camera.quaternion.copy(to.quaternion);
      }
    }

    this.stage.update(delta, { activeIndex: this.index, progress: this.progress });
    this.stage.render();
  }

  /* --------------------------------------------------------------- input */

  #bindInput() {
    const stageEl = this.stage.container;

    /* Wheel: one gesture is one slide, not one slide per raw event. */
    let accumulated = 0;
    let lockedUntil = 0;
    let lastEvent = 0;

    stageEl.addEventListener(
      'wheel',
      (event) => {
        if (event.ctrlKey) return; // pinch-zoom
        if (event.target instanceof Element && event.target.closest('[data-no-wheel-nav]')) return;

        event.preventDefault();
        const now = performance.now();
        if (now - lastEvent > 220) accumulated = 0;
        lastEvent = now;
        if (now < lockedUntil) return;

        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
        const delta = event.deltaY * unit;
        if (Math.sign(delta) !== Math.sign(accumulated)) accumulated = 0;
        accumulated += delta;

        if (Math.abs(accumulated) >= 42) {
          accumulated > 0 ? this.next() : this.previous();
          accumulated = 0;
          lockedUntil = now + 380;
        }
      },
      { passive: false },
    );

    /* Keyboard. */
    window.addEventListener('keydown', (event) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable="true"]')
      )
        return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const onControl = target instanceof Element && target.closest('button, a, summary');

      switch (event.key) {
        case 'ArrowRight':
        case 'ArrowDown':
        case 'PageDown':
          event.preventDefault();
          this.next();
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
        case 'PageUp':
          event.preventDefault();
          this.previous();
          break;
        case ' ':
        case 'Spacebar':
          if (onControl) return; // let the control activate
          event.preventDefault();
          event.shiftKey ? this.previous() : this.next();
          break;
        case 'Home':
          event.preventDefault();
          this.first();
          break;
        case 'End':
          event.preventDefault();
          this.last();
          break;
        default:
          break;
      }
    });

    /* Touch: a horizontal or vertical swipe across the stage. */
    let touchStart = null;
    stageEl.addEventListener(
      'touchstart',
      (event) => {
        if (event.touches.length !== 1) return;
        touchStart = {
          x: event.touches[0].clientX,
          y: event.touches[0].clientY,
          time: performance.now(),
        };
      },
      { passive: true },
    );
    stageEl.addEventListener(
      'touchend',
      (event) => {
        if (!touchStart) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - touchStart.x;
        const dy = touch.clientY - touchStart.y;
        const elapsed = performance.now() - touchStart.time;
        touchStart = null;
        if (elapsed > 700) return;
        const travel = Math.abs(dx) > Math.abs(dy) ? dx : dy;
        if (Math.abs(travel) < 48) return;
        travel < 0 ? this.next() : this.previous();
      },
      { passive: true },
    );
  }
}

export default Engine;
