/**
 * The objects.
 *
 * Each beat is carried by one of these, and each one stands on the floor. They
 * are built once into the single shared world and never rebuilt, so moving
 * between beats is camera travel and nothing else. Geometry is shared and the
 * corpus is one InstancedMesh, because this has to hold a steady frame rate on
 * a laptop driving a projector.
 *
 * Local frames. A device is positioned at its beat's anchor and yawed to face
 * the beat's camera, so its internals are authored in the same frame as the
 * beat's type: +x right, +y up, +z toward the viewer. `g` is the floor in that
 * frame — always `-at[1]`, because the world's floor is y = 0 everywhere.
 *
 * Two objects are deliberately *not* yawed and not beat-local: the corpus bank
 * and the roadmap posts. Both are single things that several beats stand beside
 * at different points, so they live in world coordinates and only their
 * lighting changes from beat to beat.
 *
 * Every device exposes the same three things: a `group` in world space, an
 * `update(t, ctx)` called only while the camera is near it, and `dispose()`.
 * Materials that should dim with the beat register themselves in `fadables`.
 */

import * as THREE from 'three';
import { RIDGE, MILESTONES } from './staging.js';

const UP = new THREE.Vector3(0, 1, 0);

/** Deterministic noise, so the corpus looks the same every run. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The azimuth a beat is viewed from, as a yaw about Y. */
export function yawOf(stage) {
  const from = stage.view?.from ?? [0, 0, 1];
  return Math.atan2(from[0], from[2]);
}

export class DeviceKit {
  /**
   * @param {object} options
   * @param {THREE.Scene} options.scene
   * @param {object} options.template
   * @param {number} options.worldScale
   * @param {(text:string)=>{object:THREE.Object3D, element:HTMLElement}} options.makeMarker
   */
  constructor({ scene, template, worldScale, makeMarker }) {
    this.scene = scene;
    this.template = template;
    this.s = worldScale;
    this.makeMarker = makeMarker;
    this.fadables = [];
    this.disposables = [];
    this.field = null;
    this.milestones = null;

    const c = (value) => new THREE.Color().setStyle(value);
    this.colors = {
      shard: c(template.colors.shard),
      lit: c(template.colors.shardLit),
      accent: c(template.colors.accent),
      structure: c(template.colors.structure),
      fg: c(template.colors.fg),
      muted: c(template.colors.mutedFg),
      ground: c(template.colors.ground),
    };

    /* Shared geometry. Everything structural is one of these. */
    this.geo = {
      box: new THREE.BoxGeometry(1, 1, 1),
      plane: new THREE.PlaneGeometry(1, 1),
      shard: new THREE.BoxGeometry(1, 1.32, 0.045),
      edges: new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      ring: new THREE.TorusGeometry(1, 0.006, 6, 96),
      dot: new THREE.SphereGeometry(1, 8, 6),
    };
    for (const g of Object.values(this.geo)) this.disposables.push(g);
  }

  /* ------------------------------------------------------------ helpers */

  line(points, color, opacity = 0.5) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    const object = new THREE.LineSegments(geometry, material);
    object.frustumCulled = false;
    this.disposables.push(geometry, material);
    this.fadables.push({ material, base: opacity });
    return object;
  }

  wireBox(size, color, opacity = 0.55) {
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    const mesh = new THREE.LineSegments(this.geo.edges, material);
    mesh.scale.set(size[0], size[1], size[2]);
    this.disposables.push(material);
    this.fadables.push({ material, base: opacity });
    return mesh;
  }

  glow(color, opacity = 0.9) {
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    this.disposables.push(material);
    this.fadables.push({ material, base: opacity });
    return material;
  }

  /**
   * A beat-local frame: a group standing at the beat's anchor, yawed to face
   * the beat's camera, plus the floor height in that frame and a transform out
   * to world space for the few things that have to leave it.
   */
  frame(stage) {
    const s = this.s;
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, stage.at[1] * s, stage.at[2] * s);
    group.rotation.y = yawOf(stage);
    this.scene.add(group);
    const yaw = group.rotation.y;
    const origin = group.position.clone();
    return {
      group,
      g: -stage.at[1],
      yaw,
      toWorld: (x, y, z) =>
        new THREE.Vector3(x * s, y * s, z * s).applyAxisAngle(UP, yaw).add(origin),
    };
  }

  /** A faint survey mark on the floor: this is a place, and places are marked. */
  groundMark(group, g, half = 7, opacity = 0.3) {
    const s = this.s;
    const y = g * s;
    const h = half * s;
    const t = h * 0.3;
    const points = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        points.push(sx * h, y, sz * h, sx * (h - t), y, sz * h);
        points.push(sx * h, y, sz * h, sx * h, y, sz * (h - t));
      }
    }
    group.add(this.line(points, this.colors.structure, opacity));
  }

  /* --------------------------------------------------------- the corpus */

  /**
   * 246 filing shards as one InstancedMesh, arranged as a long low bank
   * standing on the floor, with 107,678 passages as the finer grain through the
   * same volume. Built once in world space; the three beats stationed along it
   * only change how it is lit.
   *
   * Shards are kept clear of the places type stands, so no line of copy ever
   * has to compete with a document behind it.
   */
  buildField(keepClear = []) {
    if (this.field) return this.field;
    const s = this.s;
    const random = rng(20151026);
    const spanX = (RIDGE.to - RIDGE.from) * s;
    const x0 = RIDGE.from * s;
    const cz = RIDGE.z * s;
    const hz = RIDGE.halfDepth * s;
    const height = RIDGE.height * s;

    const count = RIDGE.shards;
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    this.disposables.push(material);
    const mesh = new THREE.InstancedMesh(this.geo.shard, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;

    const positions = [];
    const dummy = new THREE.Object3D();
    const clear = keepClear.map((p) => new THREE.Vector3(p[0], p[1], p[2]));

    for (let i = 0; i < count; i += 1) {
      let x = 0;
      let y = 0;
      let z = 0;
      for (let attempt = 0; attempt < 12; attempt += 1) {
        x = x0 + random() * spanX;
        /* Denser toward the floor: a bank, not a cube hanging in the air. */
        y = Math.pow(random(), 1.5) * height + 0.7 * s;
        z = cz + (random() * 2 - 1) * hz;
        const near = clear.some((p) => Math.hypot(x - p.x, y - p.y, z - p.z) < 12 * s);
        if (!near) break;
      }
      const scale = (0.8 + random() * 0.55) * s;
      dummy.position.set(x, y, z);
      dummy.rotation.set((random() - 0.5) * 0.22, (random() - 0.5) * 1.1, (random() - 0.5) * 0.1);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, this.colors.shard);
      positions.push(new THREE.Vector3(x, y, z));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);

    /* The finer grain: one point per retrievable passage. */
    const grainCount = this.template.environment.grain.count;
    const grain = new Float32Array(grainCount * 3);
    for (let i = 0; i < grainCount; i += 1) {
      grain[i * 3] = x0 + random() * spanX;
      grain[i * 3 + 1] = Math.pow(random(), 1.4) * height * 1.04 + 0.2 * s;
      grain[i * 3 + 2] = cz + (random() * 2 - 1) * hz * 1.04;
    }
    const grainGeo = new THREE.BufferGeometry();
    grainGeo.setAttribute('position', new THREE.BufferAttribute(grain, 3));
    const grainMat = new THREE.PointsMaterial({
      color: new THREE.Color().setStyle(this.template.colors.grain),
      size: this.template.environment.grain.size * s,
      sizeAttenuation: true,
      transparent: true,
      opacity: this.template.environment.grain.opacity,
      depthWrite: false,
    });
    const points = new THREE.Points(grainGeo, grainMat);
    points.frustumCulled = false;
    this.scene.add(points);
    this.disposables.push(grainGeo, grainMat);
    this.fadables.push({ material: grainMat, base: this.template.environment.grain.opacity });

    this.field = {
      mesh,
      points,
      positions,
      count,
      colour: new THREE.Color(),
      state: new Float32Array(count),
      dummy: new THREE.Object3D(),
    };
    return this.field;
  }

  /** Write per-instance brightness from the 0..1 state array. */
  paintField() {
    const field = this.field;
    for (let i = 0; i < field.count; i += 1) {
      field.colour.copy(this.colors.shard).lerp(this.colors.lit, field.state[i]);
      field.mesh.setColorAt(i, field.colour);
    }
    field.mesh.instanceColor.needsUpdate = true;
  }

  /**
   * The twelve roadmap posts, in world space. Two beats stand at different
   * points along this line, so it is built once and only its lighting changes
   * — walking from one beat to the other walks you down the line.
   */
  buildMilestones() {
    if (this.milestones) return this.milestones;
    const s = this.s;
    const group = new THREE.Group();
    const posts = [];
    const markers = [];
    const base = [];

    for (let i = 0; i < MILESTONES.count; i += 1) {
      const x = MILESTONES.x(i) * s;
      const z = MILESTONES.z(i) * s;
      const h = MILESTONES.height * s;

      const shaft = new THREE.Mesh(this.geo.box, this.glow(this.colors.structure, 0.85));
      shaft.scale.set(0.3 * s, h, 0.3 * s);
      shaft.position.set(x, h / 2, z);
      group.add(shaft);

      const cap = new THREE.Mesh(this.geo.dot, this.glow(this.colors.accent, 0.9));
      cap.scale.setScalar(0.34 * s);
      cap.position.set(x, h + 0.3 * s, z);
      group.add(cap);

      base.push(x - 2.2 * s, 0, z, x + 2.2 * s, 0, z);

      const marker = this.makeMarker(String(i + 1).padStart(2, '0'));
      marker.object.position.set(x + 1.8 * s, h + 2.2 * s, z);
      markers.push(marker);
      posts.push({ shaft, cap });
    }
    group.add(this.line(base, this.colors.structure, 0.35));
    this.scene.add(group);

    this.milestones = { group, posts, markers };
    return this.milestones;
  }

  /* ---------------------------------------------------------- the beats */

  build(name, stage, slide) {
    const builder = this[`device_${name}`];
    if (!builder) return null;
    return builder.call(this, stage, slide);
  }

  device_none() {
    return { group: null, update: () => {} };
  }

  /**
   * Nothing but a mark on the ground. The pause lives here; the three quiet
   * beats drop even the mark, so the frame is the horizon and the words.
   */
  device_clearing(stage) {
    const { group, g } = this.frame(stage);
    if (!stage.quiet) this.groundMark(group, g, 9, 0.34);
    return { group, update: () => {} };
  }

  /** One slab standing alone on open ground. The deck's first object. */
  device_monument(stage) {
    const s = this.s;
    const { group, g } = this.frame(stage);
    const height = 11.5;
    const x = 9;

    const slab = this.wireBox([2.4 * s, height * s, 1 * s], this.colors.structure, 0.85);
    slab.position.set(x * s, (g + height / 2) * s, -16 * s);
    group.add(slab);

    const core = new THREE.Mesh(this.geo.box, this.glow(this.colors.accent, 0.08));
    core.scale.set(2 * s, (height - 0.7) * s, 0.5 * s);
    core.position.copy(slab.position);
    group.add(core);

    /* A single lit seam running up one edge, and nothing else. */
    const seamMat = this.glow(this.colors.accent, 0.9);
    const seam = new THREE.Mesh(this.geo.box, seamMat);
    seam.scale.set(0.07 * s, height * s, 0.07 * s);
    seam.position.set((x - 1.2) * s, (g + height / 2) * s, -15.5 * s);
    group.add(seam);

    this.groundMark(group, g, 15, 0.3);

    return {
      group,
      update: (t) => {
        seamMat.opacity = 0.55 + 0.35 * Math.sin(t * 0.45);
      },
    };
  }

  /** Five posts stepping away across the floor: the shape of the next half hour. */
  device_markers(stage) {
    const s = this.s;
    const { group, g } = this.frame(stage);

    const posts = [];
    const ticks = [];
    for (const spot of stage.posts ?? []) {
      const top = spot[1];
      const x = spot[0];
      const z = spot[2];

      const shaft = new THREE.Mesh(this.geo.box, this.glow(this.colors.structure, 0.7));
      shaft.scale.set(0.09 * s, (top - g) * s, 0.09 * s);
      shaft.position.set(x * s, ((top + g) / 2) * s, z * s);
      group.add(shaft);

      const capMat = this.glow(this.colors.accent, 0.9);
      const cap = new THREE.Mesh(this.geo.box, capMat);
      cap.scale.set(2.4 * s, 0.05 * s, 0.05 * s);
      cap.position.set((x + 1.1) * s, top * s, z * s);
      group.add(cap);
      posts.push(cap);

      ticks.push(x * s, g * s, z * s, (x + 2.2) * s, g * s, z * s);
    }
    group.add(this.line(ticks, this.colors.structure, 0.4));

    return {
      group,
      update: (t) => {
        posts.forEach((cap, i) => {
          const phase = (t * 0.33 - i * 0.12) % 1;
          const pulse = 0.4 + 0.6 * Math.max(0, 1 - Math.abs(phase - 0.2) * 5);
          cap.material.opacity = 0.9 * (0.45 + 0.55 * pulse);
        });
      },
    };
  }

  /**
   * The bank of filings, lit two ways.
   *
   *   serial    one shard at a time with a short trail — the labour
   *   parallel  a scatter lighting together down its whole length — retrieval
   */
  device_ridge(stage) {
    const field = this.buildField();
    const mode = stage.mode ?? 'parallel';
    const { group, g } = this.frame(stage);
    this.groundMark(group, g, 11, 0.24);

    let cursor = 0;
    let clock = 0;
    const picks = [];
    const random = rng(99 + mode.length);

    return {
      group,
      update: (t, { delta }) => {
        clock += delta;
        if (mode === 'serial') {
          /* One document at a time. Deliberately slow — the point is the pace. */
          const step = 0.42;
          while (clock > step) {
            clock -= step;
            field.state[cursor] = 1;
            cursor = (cursor + 1) % field.count;
          }
          for (let i = 0; i < field.count; i += 1) {
            field.state[i] = Math.max(0, field.state[i] - delta * 0.45);
          }
          field.state[cursor] = 1;
        } else {
          /* Everything at once, in waves down the length of the bank. */
          if (clock > 1.6 || picks.length === 0) {
            clock = 0;
            picks.length = 0;
            for (let i = 0; i < 38; i += 1) picks.push(Math.floor(random() * field.count));
          }
          for (let i = 0; i < field.count; i += 1) {
            field.state[i] = Math.max(0, field.state[i] - delta * 0.9);
          }
          const rise = Math.min(1, clock * 3.4);
          for (const index of picks) field.state[index] = Math.max(field.state[index], rise);
        }
        this.paintField();
      },
    };
  }

  /**
   * Receipts. A claim lying on the floor in front of the words, threads running
   * back across open ground to the exact shards it came from, and those shards
   * lifting clear of the bank to number themselves. This is the product's whole
   * argument, and it is the one moment the emptiness is used to show distance
   * rather than to show restraint.
   */
  device_threads(stage) {
    const field = this.buildField();
    const s = this.s;
    const { group, g, toWorld } = this.frame(stage);
    this.groundMark(group, g, 13, 0.24);

    /* The claim: a single lit bar on the floor, directly below the words. */
    const claimLocal = [0, g + 0.8, 27];
    const anchor = toWorld(...claimLocal);

    const count = stage.threads ?? 6;
    const random = rng(246);
    const chosen = [];
    for (let i = 0; i < count; i += 1) chosen.push(Math.floor(random() * field.count));

    /* Where each cited shard surfaces to: out to the left, back toward the
       bank, and lifting as it goes — so the threads read as distance across
       the floor rather than as decoration laid over the words. */
    const surfaced = chosen.map((_, i) => {
      const step = Math.floor(i / 2);
      const side = i % 2 === 0 ? 1 : 1.35;
      return toWorld(
        -(20 + step * 9) * side,
        g + 3 + step * 2.6 + (i % 2) * 1.6,
        -(6 + step * 11) - (i % 2) * 5,
      );
    });

    const threadPoints = new Float32Array(count * 6);
    const threadGeo = new THREE.BufferGeometry();
    threadGeo.setAttribute('position', new THREE.BufferAttribute(threadPoints, 3));
    const threadMat = new THREE.LineBasicMaterial({
      color: this.colors.accent,
      transparent: true,
      opacity: 0.75,
    });
    const threads = new THREE.LineSegments(threadGeo, threadMat);
    threads.frustumCulled = false;
    this.scene.add(threads);
    this.disposables.push(threadGeo, threadMat);
    this.fadables.push({ material: threadMat, base: 0.75 });

    const claimMat = this.glow(this.colors.fg, 0.85);
    const claim = new THREE.Mesh(this.geo.box, claimMat);
    claim.scale.set(15 * s, 0.05 * s, 0.05 * s);
    claim.position.set(claimLocal[0] * s, claimLocal[1] * s, claimLocal[2] * s);
    group.add(claim);

    /* A travelling pip per thread, and a numeral at the far end. */
    const pipMat = this.glow(this.colors.accent, 1);
    const pips = [];
    const markers = [];
    for (let i = 0; i < count; i += 1) {
      const pip = new THREE.Mesh(this.geo.dot, pipMat);
      pip.scale.setScalar(0.1 * s);
      this.scene.add(pip);
      pips.push(pip);
      markers.push(this.makeMarker(String(i + 1).padStart(2, '0')));
    }

    const spread = new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, yawOf(stage));

    return {
      group,
      update: (t, { delta }) => {
        for (let i = 0; i < field.count; i += 1) {
          field.state[i] = Math.max(0, field.state[i] - delta * 0.7);
        }
        chosen.forEach((index, i) => {
          field.state[index] = 1;
          /* Lift the cited shard clear of the bank, toward its place. */
          const target = surfaced[i];
          const hover = 0.5 + 0.5 * Math.sin(t * 0.5 + i);
          field.dummy.position.copy(field.positions[index]).lerp(target, 0.84 + hover * 0.1);
          field.dummy.rotation.set(0, Math.sin(t * 0.2 + i) * 0.25, 0);
          field.dummy.scale.setScalar(2.1 * s);
          field.dummy.updateMatrix();
          field.mesh.setMatrixAt(index, field.dummy.matrix);

          const from = field.dummy.position;
          const foot = anchor.clone().addScaledVector(spread, (i - (count - 1) / 2) * 2.3 * s);
          threadPoints[i * 6] = foot.x;
          threadPoints[i * 6 + 1] = foot.y;
          threadPoints[i * 6 + 2] = foot.z;
          threadPoints[i * 6 + 3] = from.x;
          threadPoints[i * 6 + 4] = from.y;
          threadPoints[i * 6 + 5] = from.z;

          const travel = (t * 0.45 + i * 0.17) % 1;
          pips[i].position.lerpVectors(foot, from, travel);
          markers[i].object.position.set(from.x, from.y + 2.1 * s, from.z + 1.4 * s);
        });
        field.mesh.instanceMatrix.needsUpdate = true;
        threadGeo.attributes.position.needsUpdate = true;
        this.paintField();
      },
    };
  }

  /** Four columns of light standing on the plain, one per outcome. */
  device_beacons(stage) {
    const s = this.s;
    const { group, g } = this.frame(stage);
    const height = 30;
    const beams = [];

    (stage.beacons ?? []).forEach((x) => {
      const material = this.glow(this.colors.accent, 0.8);
      const beam = new THREE.Mesh(this.geo.box, material);
      beam.scale.set(0.14 * s, height * s, 0.14 * s);
      beam.position.set(x * s, (g + height / 2) * s, -19 * s);
      group.add(beam);
      beams.push(beam);

      const foot = new THREE.Mesh(this.geo.dot, this.glow(this.colors.accent, 0.8));
      foot.scale.setScalar(0.22 * s);
      foot.position.set(x * s, g * s, -19 * s);
      group.add(foot);
    });

    this.groundMark(group, g, 26, 0.26);

    return {
      group,
      update: (t) => {
        beams.forEach((beam, i) => {
          const wave = 0.55 + 0.45 * Math.sin(t * 0.5 + i * 1.3);
          beam.material.opacity = 0.8 * (0.5 + 0.5 * wave);
          beam.scale.y = (height + Math.sin(t * 0.4 + i) * 4) * s;
          beam.position.y = (g + beam.scale.y / s / 2) * s;
        });
      },
    };
  }

  /**
   * The roadmap line, seen from one of its two stations. The posts themselves
   * are world-space and shared; this only decides which six are lit.
   */
  device_posts(stage) {
    const milestones = this.buildMilestones();
    const first = stage.first ?? 0;
    const { group, g } = this.frame(stage);
    this.groundMark(group, g, 12, 0.26);

    return {
      group,
      update: (t) => {
        milestones.posts.forEach((post, i) => {
          const here = i >= first && i < first + 6;
          const pulse = here ? 0.55 + 0.45 * Math.sin(t * 0.9 - i * 0.5) : 0.18;
          post.cap.material.opacity = 0.95 * pulse;
          post.cap.scale.setScalar((here ? 0.38 : 0.22) * this.s);
          post.shaft.material.opacity = here ? 0.8 : 0.3;
        });
      },
    };
  }

  /** The vantage at the end: the route behind you, drawn as marks on the floor. */
  device_overlook(stage) {
    const s = this.s;
    const { group, g } = this.frame(stage);
    const points = [];
    /* A line of survey marks running back the way you came. */
    for (let i = 1; i <= 14; i += 1) {
      const x = -i * 22 * s;
      const z = -(40 + i * 9) * s;
      points.push(x - 2.4 * s, g * s, z, x + 2.4 * s, g * s, z);
      points.push(x, g * s, z - 2.4 * s, x, g * s, z + 2.4 * s);
    }
    group.add(this.line(points, this.colors.structure, 0.42));
    this.groundMark(group, g, 16, 0.3);
    return { group, update: () => {} };
  }

  /**
   * Three volumes standing on the floor.
   *
   *   processes  agent / API / interface, with a signed link between the API
   *              and the agent. The API box is drawn hollow and faces outward:
   *              it is the one exposed to the internet and it holds no key.
   *   stores     three stores with one thread running straight through them.
   */
  device_volumes(stage) {
    const s = this.s;
    const stores = stage.mode === 'stores';
    const { group, g } = this.frame(stage);

    const size = [8.4 * s, 6.4 * s, 6.4 * s];
    const y = (g + 3.4) * s;
    const centres = [-15.6, 0, 15.6].map((x) => new THREE.Vector3(x * s, y, -4 * s));
    /* In the process view the exposed box is the middle one: the API. */
    const hollow = stores ? -1 : 1;

    centres.forEach((centre, i) => {
      const box = this.wireBox(
        size,
        i === hollow ? this.colors.accent : this.colors.structure,
        0.7,
      );
      box.position.copy(centre);
      group.add(box);
      if (i !== hollow) {
        /* A core — the thing the box is holding. The hollow one has none. */
        const core = new THREE.Mesh(this.geo.box, this.glow(this.colors.accent, 0.5));
        core.scale.set(2.2 * s, 2.2 * s, 2.2 * s);
        core.position.copy(centre);
        group.add(core);
      }
    });

    this.groundMark(group, g, 22, 0.24);

    let link = null;
    let pip = null;
    if (stores) {
      /* One id, threaded straight through all three stores. */
      group.add(this.line([-26 * s, y, -4 * s, 26 * s, y, -4 * s], this.colors.accent, 0.8));
      pip = new THREE.Mesh(this.geo.dot, this.glow(this.colors.fg, 1));
      pip.scale.setScalar(0.16 * s);
      group.add(pip);
      link = {
        from: new THREE.Vector3(-26 * s, y, -4 * s),
        to: new THREE.Vector3(26 * s, y, -4 * s),
      };
    } else {
      /* The signed link: API to agent. The other leg is ordinary traffic. */
      const a = centres[1].clone().add(new THREE.Vector3(-4.2 * s, 0, 0));
      const b = centres[0].clone().add(new THREE.Vector3(4.2 * s, 0, 0));
      group.add(this.line([a.x, a.y, a.z, b.x, b.y, b.z], this.colors.accent, 0.85));
      const c = centres[1].clone().add(new THREE.Vector3(4.2 * s, 0, 0));
      const d = centres[2].clone().add(new THREE.Vector3(-4.2 * s, 0, 0));
      group.add(this.line([c.x, c.y, c.z, d.x, d.y, d.z], this.colors.structure, 0.6));
      pip = new THREE.Mesh(this.geo.dot, this.glow(this.colors.accent, 1));
      pip.scale.setScalar(0.16 * s);
      group.add(pip);
      link = { from: a, to: b };
    }

    return {
      group,
      update: (t) => {
        if (!pip) return;
        const travel = (t * 0.38) % 1;
        pip.position.lerpVectors(link.from, link.to, travel);
        pip.material.opacity = 0.35 + 0.65 * Math.sin(Math.PI * travel);
      },
    };
  }

  /** The trust boundary: a wall on open ground, with a packet that expires on it. */
  device_edge(stage) {
    const s = this.s;
    const { group, g } = this.frame(stage);
    const y = (g + 3) * s;

    /* The boundary. A plane you can see through, not a wall. */
    const planeMat = new THREE.MeshBasicMaterial({
      color: this.colors.accent,
      transparent: true,
      opacity: 0.07,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.disposables.push(planeMat);
    this.fadables.push({ material: planeMat, base: 0.07 });
    const plane = new THREE.Mesh(this.geo.plane, planeMat);
    plane.scale.set(0.02 * s, 16 * s, 30 * s);
    plane.rotation.y = Math.PI / 2;
    plane.position.set(2 * s, (g + 8) * s, -4 * s);
    group.add(plane);

    const seam = [];
    for (let i = 0; i <= 8; i += 1) {
      seam.push(2 * s, (g + i * 2) * s, -19 * s, 2 * s, (g + i * 2) * s, 11 * s);
    }
    group.add(this.line(seam, this.colors.accent, 0.22));

    /* The exposed side: an open frame with nothing in it. */
    const exposed = this.wireBox([7.6 * s, 5.6 * s, 5.6 * s], this.colors.accent, 0.75);
    exposed.position.set(-7.4 * s, y, -4 * s);
    group.add(exposed);

    /* The other side: the one holding the keys. */
    const vault = this.wireBox([7.6 * s, 5.6 * s, 5.6 * s], this.colors.structure, 0.7);
    vault.position.set(11.4 * s, y, -4 * s);
    group.add(vault);
    const core = new THREE.Mesh(this.geo.box, this.glow(this.colors.accent, 0.55));
    core.scale.setScalar(1.9 * s);
    core.position.copy(vault.position);
    group.add(core);

    this.groundMark(group, g, 20, 0.24);

    const packetMat = this.glow(this.colors.fg, 1);
    const packet = new THREE.Mesh(this.geo.box, packetMat);
    packet.scale.set(0.9 * s, 0.26 * s, 0.26 * s);
    group.add(packet);

    const from = new THREE.Vector3(-7.4 * s, y, -4 * s);
    const to = new THREE.Vector3(11.4 * s, y, -4 * s);

    return {
      group,
      update: (t) => {
        /* Cross, then expire in place: the header is dead inside the window. */
        const cycle = (t * 0.3) % 1;
        const travel = Math.min(1, cycle / 0.55);
        packet.position.lerpVectors(from, to, travel);
        packetMat.opacity = cycle < 0.55 ? 1 : Math.max(0, 1 - (cycle - 0.55) / 0.3);
        packet.scale.y = (0.26 - 0.16 * Math.max(0, (cycle - 0.55) / 0.45)) * s;
      },
    };
  }

  /** One variable picks the brain. The memory stays on the ground. */
  device_swap(stage) {
    const s = this.s;
    const { group, g } = this.frame(stage);

    /* The base: the embedding store. It never moves. */
    const base = this.wireBox([13 * s, 3.6 * s, 7 * s], this.colors.structure, 0.72);
    base.position.set(0, (g + 1.8) * s, -4 * s);
    group.add(base);
    const grainMat = this.glow(this.colors.accent, 0.3);
    const grainBlock = new THREE.Mesh(this.geo.box, grainMat);
    grainBlock.scale.set(11.6 * s, 2.4 * s, 5.6 * s);
    grainBlock.position.copy(base.position);
    group.add(grainBlock);

    const socket = this.wireBox([7 * s, 0.1 * s, 7 * s], this.colors.accent, 0.6);
    socket.position.set(0, (g + 3.7) * s, -4 * s);
    group.add(socket);

    const headA = new THREE.Mesh(this.geo.box, this.glow(this.colors.accent, 0.8));
    headA.scale.set(5.6 * s, 3.4 * s, 5.6 * s);
    group.add(headA);
    const headB = new THREE.Mesh(this.geo.box, this.glow(this.colors.fg, 0.55));
    headB.scale.set(5.6 * s, 3.4 * s, 5.6 * s);
    group.add(headB);

    this.groundMark(group, g, 15, 0.24);

    return {
      group,
      update: (t) => {
        /* One head lifts out of the socket as the other drops in. */
        const cycle = (t * 0.16) % 1;
        const lift = Math.sin(cycle * Math.PI * 2);
        headA.position.set(0, (g + 5.5 + Math.max(0, lift) * 9) * s, -4 * s);
        headB.position.set(0, (g + 5.5 + Math.max(0, -lift) * 9) * s, -4 * s);
        headA.material.opacity = 0.8 - Math.max(0, lift) * 0.45;
        headB.material.opacity = 0.55 - Math.max(0, -lift) * 0.3;
      },
    };
  }

  /** Depth as shells expanding across the floor: one search, two, six. */
  device_shells(stage) {
    const s = this.s;
    const { group, g } = this.frame(stage);
    /* The outermost shell is tangent to the floor: a ring that sinks through
       the ground reads as a mistake, not as a wave. */
    const centre = new THREE.Vector3(16 * s, (g + 12) * s, -18 * s);

    const origin = new THREE.Mesh(this.geo.dot, this.glow(this.colors.fg, 1));
    origin.scale.setScalar(0.22 * s);
    origin.position.copy(centre);
    group.add(origin);

    const radii = [4.5, 8, 12];
    const searches = [1, 2, 6];
    const shells = [];
    radii.forEach((radius, shellIndex) => {
      const material = this.glow(this.colors.accent, 0.5 - shellIndex * 0.1);
      for (const axis of ['x', 'y']) {
        const ring = new THREE.Mesh(this.geo.ring, material);
        ring.scale.setScalar(radius * s);
        ring.position.copy(centre);
        if (axis === 'x') ring.rotation.x = Math.PI / 2;
        else ring.rotation.y = Math.PI / 2;
        group.add(ring);
      }
      /* One pip per search the setting spends. */
      const pips = [];
      for (let i = 0; i < searches[shellIndex]; i += 1) {
        const pip = new THREE.Mesh(this.geo.dot, this.glow(this.colors.accent, 0.95));
        pip.scale.setScalar(0.16 * s);
        group.add(pip);
        pips.push(pip);
      }
      shells.push({ radius, pips, material });
    });

    this.groundMark(group, g, 18, 0.24);

    return {
      group,
      update: (t) => {
        shells.forEach((shell, shellIndex) => {
          shell.pips.forEach((pip, i) => {
            const angle = t * (0.3 + shellIndex * 0.08) + (i / shell.pips.length) * Math.PI * 2;
            pip.position.set(
              centre.x + Math.cos(angle) * shell.radius * s,
              centre.y + Math.sin(angle * 0.6 + shellIndex) * shell.radius * 0.34 * s,
              centre.z + Math.sin(angle) * shell.radius * s,
            );
          });
        });
      },
    };
  }

  /** Live answering: tokens emitting along a line, a report stacking on the floor. */
  device_stream(stage) {
    const s = this.s;
    const { group, g } = this.frame(stage);
    /* Low, in the empty band between the words and the floor. Put at the
       composition's centre height it disappears behind the two columns. */
    const y = (g + 2.6) * s;

    const count = 44;
    const material = this.glow(this.colors.accent, 0.9);
    const ticks = new THREE.InstancedMesh(this.geo.box, material, count);
    ticks.frustumCulled = false;
    ticks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const dummy = new THREE.Object3D();
    const colour = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      dummy.position.set((-15 + (i / (count - 1)) * 24) * s, y, 4 * s);
      dummy.scale.set(0.07 * s, 0.9 * s, 0.07 * s);
      dummy.updateMatrix();
      ticks.setMatrixAt(i, dummy.matrix);
      ticks.setColorAt(i, this.colors.shard);
    }
    group.add(ticks);

    /* The queued report: blocks stacking up off the floor, in the dark. */
    const blockMat = this.glow(this.colors.structure, 0.8);
    const blocks = [];
    for (let i = 0; i < 6; i += 1) {
      const block = new THREE.Mesh(this.geo.box, blockMat.clone());
      this.disposables.push(block.material);
      this.fadables.push({ material: block.material, base: 0.8 });
      block.scale.set(6 * s, 0.5 * s, 3 * s);
      block.position.set(13 * s, (g + 0.4 + i * 0.95) * s, 2 * s);
      group.add(block);
      blocks.push(block);
    }

    this.groundMark(group, g, 17, 0.24);

    return {
      group,
      update: (t) => {
        const head = (t * 0.33) % 1.25;
        for (let i = 0; i < count; i += 1) {
          const at = i / (count - 1);
          const on = at < head ? 1 : 0;
          colour.copy(this.colors.shard).lerp(this.colors.lit, on);
          ticks.setColorAt(i, colour);
          dummy.position.set((-15 + at * 24) * s, y, 4 * s);
          dummy.scale.set(0.07 * s, (0.5 + on * (0.6 + 0.5 * Math.sin(i * 1.7))) * s, 0.07 * s);
          dummy.updateMatrix();
          ticks.setMatrixAt(i, dummy.matrix);
        }
        ticks.instanceColor.needsUpdate = true;
        ticks.instanceMatrix.needsUpdate = true;
        blocks.forEach((block, i) => {
          const on = ((t * 0.18) % 1) * 6 > i ? 1 : 0.25;
          block.material.opacity = 0.8 * on;
        });
      },
    };
  }

  /** What is built, beside the span that is not measured yet. */
  device_gauge(stage) {
    const s = this.s;
    const { group, g } = this.frame(stage);
    const y = (g + 5.4) * s;

    /* Built: a lattice that stands up on its own. */
    const lattice = new THREE.Group();
    for (let x = 0; x < 3; x += 1) {
      for (let h = 0; h < 3; h += 1) {
        const cell = this.wireBox([3.4 * s, 3.4 * s, 3.4 * s], this.colors.structure, 0.9);
        cell.position.set((x - 1) * 3.4 * s, (h - 1) * 3.4 * s, 0);
        lattice.add(cell);
      }
    }
    lattice.position.set(-13 * s, y, -6 * s);
    group.add(lattice);

    /* The scale, with no marks on it. One band is lit, and that is all we know. */
    group.add(this.line([2 * s, y, -6 * s, 24 * s, y, -6 * s], this.colors.structure, 0.9));
    const band = new THREE.Mesh(this.geo.box, this.glow(this.colors.accent, 0.8));
    band.scale.set(1.8 * s, 3 * s, 0.06 * s);
    band.position.set(THREE.MathUtils.lerp(2, 24, 0.49) * s, y, -6 * s);
    group.add(band);

    this.groundMark(group, g, 20, 0.24);

    return {
      group,
      update: (t) => {
        band.material.opacity = 0.55 + 0.3 * Math.sin(t * 0.8);
        lattice.rotation.y = Math.sin(t * 0.12) * 0.12;
      },
    };
  }

  dispose() {
    for (const item of this.disposables) item.dispose?.();
  }
}

export default DeviceKit;
