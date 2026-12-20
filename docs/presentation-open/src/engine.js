/**
 * The engine.
 *
 * Owns beat state, every navigation input, and the camera. It knows nothing
 * about how a beat looks and nothing about Three.js beyond the World interface
 * it is handed.
 *
 * Travel is a curve, not a cut: position follows a quadratic through a control
 * point that bows the path away from whatever lies between, and orientation is
 * slerped. When the camera arrives it keeps drifting, slowly, so the space never
 * freezes into a photograph — except on the quiet beats, which settle completely.
 *
 * Selecting a beat updates state immediately; the camera catches up. A request
 * made mid-flight retargets from the current interpolated transform rather than
 * snapping back to where it came from.
 */

import { THREE, clamp } from './world.js';

const EASING = {
  quintInOut: (t) => (t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2),
  cubicInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
};

const UP = new THREE.Vector3(0, 1, 0);

export class Engine {
  constructor({ world, slides, template, onChange }) {
    this.world = world;
    this.slides = slides;
    this.template = template;
    this.onChange = onChange ?? (() => {});

    this.index = 0;
    this.progress = 1;
    this.time = 0;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.transition = null;
    this.timer = new THREE.Timer();
    this.paused = document.hidden;
    this.delta = 1 / 60;

    this.#place(0);
    this.#bindInput();

    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => {
      this.reducedMotion = event.matches;
    });
    document.addEventListener('visibilitychange', () => {
      this.paused = document.hidden;
    });
  }

  get count() {
    return this.slides.length;
  }

  get slide() {
    return this.slides[this.index];
  }

  /* ---------------------------------------------------------- navigation */

  goTo(index, { immediate = false } = {}) {
    const target = clamp(Math.round(index), 0, this.count - 1);
    const changed = target !== this.index;
    const previous = this.index;
    this.index = target;

    const destination = this.world.destination(target);

    if (immediate || this.reducedMotion) {
      this.transition = null;
      this.world.camera.position.copy(destination.position);
      this.world.camera.quaternion.copy(destination.quaternion);
      this.progress = 1;
    } else {
      const from = {
        position: this.world.camera.position.clone(),
        quaternion: this.world.camera.quaternion.clone(),
      };

      /* The control point. An authored `via` wins; otherwise bow the path out
         across the floor so the camera swings around what it is leaving rather
         than driving through it. The lift is deliberately small: on a traverse,
         a camera that rises on every hop stops reading as crossing ground and
         starts reading as flying over it. */
      const mid = from.position.clone().lerp(destination.position, 0.5);
      let control;
      if (destination.via) {
        control = destination.via.clone();
      } else {
        const travel = from.position.distanceTo(destination.position);
        const direction = destination.position.clone().sub(from.position).normalize();
        const side = new THREE.Vector3().crossVectors(direction, UP).normalize();
        const bow = travel * this.template.transitions.arc;
        control = mid
          .addScaledVector(side, bow * (target > previous ? 0.6 : -0.6))
          .addScaledVector(UP, bow * (this.template.transitions.lift ?? 0.45));
      }

      const travel = from.position.distanceTo(destination.position);
      const hops = clamp(travel / (this.world.worldScale * 40), 0.3, 5);
      const { duration, minDuration } = this.template.transitions;
      /* Rapid navigation shortens the trip; a long jump does not take five
         times as long as a single step. */
      const span = clamp(
        duration * (0.55 + 0.34 * Math.log2(1 + hops)),
        minDuration,
        duration * 1.5,
      );

      this.transition = {
        from,
        to: destination,
        control,
        start: performance.now(),
        duration: span,
      };
      this.progress = 0;
    }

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

  #place(index) {
    const destination = this.world.destination(index);
    this.world.camera.position.copy(destination.position);
    this.world.camera.quaternion.copy(destination.quaternion);
  }

  /** Re-frame after a resize without losing the current position. */
  reframe() {
    if (this.transition) {
      this.transition.to = this.world.destination(this.index);
    } else {
      this.#place(this.index);
    }
  }

  /* ---------------------------------------------------------------- loop */

  start() {
    this.world.setAnimationLoop((timestamp) => this.tick(timestamp));
  }

  stop() {
    this.world.setAnimationLoop(null);
  }

  tick(timestamp) {
    if (this.paused) return;
    this.timer.update(timestamp);
    this.delta = Math.min(this.timer.getDelta(), 0.1);
    this.time += this.delta;

    const camera = this.world.camera;

    if (this.transition) {
      const { from, to, control, start, duration } = this.transition;
      const raw = clamp((performance.now() - start) / duration, 0, 1);
      const t = (EASING[this.template.transitions.easing] ?? EASING.cubicInOut)(raw);

      /* Quadratic Bézier: one curve, no overshoot, no mid-flight reset. */
      const inverse = 1 - t;
      camera.position
        .copy(from.position)
        .multiplyScalar(inverse * inverse)
        .addScaledVector(control, 2 * inverse * t)
        .addScaledVector(to.position, t * t);
      camera.quaternion.slerpQuaternions(from.quaternion, to.quaternion, t);

      this.progress = t;
      if (raw >= 1) {
        this.transition = null;
        this.progress = 1;
        camera.position.copy(to.position);
        camera.quaternion.copy(to.quaternion);
      }
    } else if (!this.reducedMotion) {
      this.#drift();
    }

    this.world.update(this.delta, {
      activeIndex: this.index,
      progress: this.progress,
      time: this.time,
    });
    this.world.render();
  }

  /**
   * Settled drift. A slow parallax around the arrival point, re-aimed at the
   * beat's target each frame so the words stay framed. The quiet beats set
   * `idle: 0` and stop dead.
   */
  #drift() {
    const beat = this.world.beats[this.index];
    const scale = (beat.stage.idle ?? 1) * this.template.stage.idleAmplitude;
    if (scale <= 0) {
      this.world.camera.position.copy(beat.eye);
      this.world.camera.quaternion.copy(beat.quaternion);
      return;
    }

    const amplitude = beat.distance * scale;
    const speed = this.template.stage.idleSpeed;
    const t = this.time * speed;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(beat.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(beat.quaternion);

    this.world.camera.position
      .copy(beat.eye)
      .addScaledVector(right, Math.sin(t) * amplitude)
      .addScaledVector(up, Math.cos(t * 0.73) * amplitude * 0.45);

    const matrix = new THREE.Matrix4().lookAt(this.world.camera.position, beat.target, UP);
    this.world.camera.quaternion.setFromRotationMatrix(matrix);
  }

  /* --------------------------------------------------------------- input */

  #bindInput() {
    const stageEl = this.world.container;

    /* Wheel: one gesture is one beat, not one beat per raw event. */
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
          lockedUntil = now + 420;
        }
      },
      { passive: false },
    );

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
          if (onControl) return;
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

    /* Touch: a swipe across the stage. */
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

    /* Clicking the world advances, the way a remote would — but only on a short,
       stationary press, so a drag or a text selection is not a navigation. */
    let press = null;
    stageEl.addEventListener('pointerdown', (event) => {
      press =
        event.button === 0 ? { x: event.clientX, y: event.clientY, at: performance.now() } : null;
    });
    stageEl.addEventListener('pointerup', (event) => {
      const started = press;
      press = null;
      if (!started) return;
      if (event.target instanceof Element && event.target.closest('a, button, input, summary'))
        return;
      if (Math.hypot(event.clientX - started.x, event.clientY - started.y) > 6) return;
      if (performance.now() - started.at > 450) return;
      if (window.getSelection()?.toString()) return;
      this.next();
    });
  }
}

export default Engine;
