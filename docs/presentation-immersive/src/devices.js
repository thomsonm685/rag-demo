/**
 * The objects.
 *
 * Each beat is carried by one of these. They are built once into the single
 * shared world and never rebuilt, so moving between beats is camera travel and
 * nothing else. Geometry is shared across devices and the corpus is one
 * InstancedMesh, because this has to hold a steady frame rate on a laptop
 * driving a projector.
 *
 * Every device exposes the same three things: a `group` in world space, an
 * `update(t, ctx)` called only while the camera is near it, and `dispose()`.
 * Materials that should dim with the beat register themselves in `fadables`.
 */

import * as THREE from 'three';
import { FIELD, CORRIDOR, STATION_STEP, stationY } from './staging.js';

/** Deterministic noise, so the corpus looks the same every run. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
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
      shard: new THREE.PlaneGeometry(1.5, 2),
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

  /* --------------------------------------------------------- the corpus */

  /**
   * 246 filing shards as one InstancedMesh, with 107,678 passages as the finer
   * grain inside the same volume. Built once; the field beats only change how
   * it is lit.
   *
   * Shards are kept clear of the places type stands, so no line of copy ever
   * has to compete with a document behind it.
   */
  buildField(keepClear = []) {
    if (this.field) return this.field;
    const s = this.s;
    const [cx, cy, cz] = FIELD.centre.map((v) => v * s);
    const [hx, hy, hz] = FIELD.half.map((v) => v * s);
    const random = rng(20151026);

    const count = FIELD.shards;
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
        x = cx + (random() * 2 - 1) * hx;
        y = cy + (random() * 2 - 1) * hy;
        z = cz + (random() * 2 - 1) * hz;
        const near = clear.some((p) => Math.hypot(x - p.x, y - p.y, z - p.z) < 13 * s);
        if (!near) break;
      }
      const scale = (0.8 + random() * 0.55) * s;
      dummy.position.set(x, y, z);
      dummy.rotation.set((random() - 0.5) * 0.3, (random() - 0.5) * 1.1, (random() - 0.5) * 0.14);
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
      grain[i * 3] = cx + (random() * 2 - 1) * hx * 1.04;
      grain[i * 3 + 1] = cy + (random() * 2 - 1) * hy * 1.04;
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

  /* ---------------------------------------------------------- the beats */

  build(name, stage, slide) {
    const builder = this[`device_${name}`];
    if (!builder) return null;
    return builder.call(this, stage, slide);
  }

  device_none() {
    return { group: null, update: () => {} };
  }

  /** Nothing at all. The quiet beats and the pauses live here. */
  device_void(stage) {
    const s = this.s;
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, stage.at[1] * s, stage.at[2] * s);
    /* A single thin rule below the type, barely there — a horizon, not a frame.
       `rule` places it; a beat that wants nothing at all sets it to null. */
    if (stage.rule !== null) {
      const span = (stage.rule?.span ?? 9) * s;
      const y = (stage.rule?.y ?? -9.5) * s;
      group.add(this.line([-span, y, 0, span, y, 0], this.colors.structure, 0.5));
    }
    this.scene.add(group);
    return { group, update: () => {} };
  }

  /** Five rungs receding: the shape of the next half hour. */
  device_ladder(stage) {
    const s = this.s;
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, stage.at[1] * s, stage.at[2] * s);

    /* One rung per waypoint, set beside the words it belongs to. */
    const rungs = [];
    const material = this.glow(this.colors.accent, 0.85);
    for (const spot of stage.rungs ?? []) {
      const mesh = new THREE.Mesh(this.geo.box, material.clone());
      this.disposables.push(mesh.material);
      this.fadables.push({ material: mesh.material, base: 0.85 });
      mesh.scale.set(2.8 * s, 0.035 * s, 0.035 * s);
      mesh.position.set(spot[0] * s, spot[1] * s, spot[2] * s);
      group.add(mesh);
      rungs.push(mesh);
    }
    /* The spine the rungs hang off, running away into the space ahead. */
    const spine = [];
    for (let i = 0; i < rungs.length - 1; i += 1) {
      const a = rungs[i].position;
      const b = rungs[i + 1].position;
      spine.push(a.x - 1.4 * s, a.y, a.z, b.x - 1.4 * s, b.y, b.z);
    }
    if (spine.length) group.add(this.line(spine, this.colors.structure, 0.7));
    this.scene.add(group);

    return {
      group,
      update: (t) => {
        rungs.forEach((rung, i) => {
          const phase = (t * 0.33 - i * 0.12) % 1;
          const pulse = 0.4 + 0.6 * Math.max(0, 1 - Math.abs(phase - 0.2) * 5);
          rung.material.opacity = 0.85 * (0.45 + 0.55 * pulse) * (rung.userData.fade ?? 1);
        });
      },
    };
  }

  /**
   * The corpus, lit three ways.
   *
   *   serial    one shard at a time with a short trail — the labour
   *   parallel  a scatter lighting together — retrieval
   *   overview  the whole volume, with four beams rising out of it
   */
  device_field(stage) {
    const field = this.buildField();
    const s = this.s;
    const mode = stage.mode ?? 'parallel';
    const group = new THREE.Group();
    this.scene.add(group);

    /* The overview reading gets one beam per outcome, rising out of the corpus
       directly beneath the line of copy it belongs to. */
    let beams = [];
    if (mode === 'overview') {
      const material = this.glow(this.colors.accent, 0.45);
      for (const spot of stage.beams ?? []) {
        const beam = new THREE.Mesh(this.geo.box, material.clone());
        this.disposables.push(beam.material);
        this.fadables.push({ material: beam.material, base: 0.45 });
        beam.scale.set(0.07 * s, 60 * s, 0.07 * s);
        beam.position.set(
          (stage.at[0] + spot[0]) * s,
          (stage.at[1] + spot[1]) * s,
          (stage.at[2] + spot[2]) * s,
        );
        group.add(beam);
        beams.push(beam);
      }
    }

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
        } else if (mode === 'parallel') {
          /* Everything at once, in waves. */
          if (clock > 1.6 || picks.length === 0) {
            clock = 0;
            picks.length = 0;
            for (let i = 0; i < 34; i += 1) picks.push(Math.floor(random() * field.count));
          }
          for (let i = 0; i < field.count; i += 1) {
            field.state[i] = Math.max(0, field.state[i] - delta * 0.9);
          }
          const rise = Math.min(1, clock * 3.4);
          for (const index of picks) field.state[index] = Math.max(field.state[index], rise);
        } else {
          for (let i = 0; i < field.count; i += 1) {
            const wave = 0.18 + 0.12 * Math.sin(t * 0.5 + i * 0.4);
            field.state[i] = wave;
          }
          beams.forEach((beam, i) => {
            beam.scale.y = (54 + Math.sin(t * 0.55 + i * 1.3) * 12) * s;
          });
        }
        this.paintField();
      },
    };
  }

  /**
   * Receipts. A claim in the foreground, threads running back to the exact
   * shards it came from, and those shards surfacing out of the field to label
   * themselves. This is the product's whole argument.
   */
  device_threads(stage) {
    const field = this.buildField();
    const s = this.s;
    const group = new THREE.Group();
    /* The claim sits directly under the sentence that makes it. */
    const anchor = new THREE.Vector3(
      stage.at[0] * s,
      (stage.at[1] + 2.6) * s,
      (stage.at[2] + 24) * s,
    );

    const count = stage.threads ?? 6;
    const random = rng(246);
    const chosen = [];
    for (let i = 0; i < count; i += 1) chosen.push(Math.floor(random() * field.count));

    /* Where each cited shard surfaces to: out past the edges of the copy and
       back into the volume, so the threads read as depth rather than as
       decoration laid over the words. */
    const surfaced = chosen.map((_, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const step = Math.floor(i / 2);
      return new THREE.Vector3(
        anchor.x + side * (12 + step * 7) * s,
        anchor.y + side * (2.6 + step * 2.3) * s,
        anchor.z - (14 + step * 14) * s,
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
    group.add(threads);
    this.disposables.push(threadGeo, threadMat);
    this.fadables.push({ material: threadMat, base: 0.75 });

    /* The claim itself: a single lit bar the threads converge on. */
    const claimMat = this.glow(this.colors.fg, 0.8);
    const claim = new THREE.Mesh(this.geo.box, claimMat);
    claim.scale.set(14 * s, 0.025 * s, 0.025 * s);
    claim.position.copy(anchor);
    group.add(claim);

    /* A travelling pip per thread, and a numeral at the far end. */
    const pipMat = this.glow(this.colors.accent, 1);
    const pips = [];
    const markers = [];
    for (let i = 0; i < count; i += 1) {
      const pip = new THREE.Mesh(this.geo.dot, pipMat);
      pip.scale.setScalar(0.09 * s);
      group.add(pip);
      pips.push(pip);
      const marker = this.makeMarker(String(i + 1).padStart(2, '0'));
      markers.push(marker);
    }

    this.scene.add(group);

    return {
      group,
      update: (t, { delta }) => {
        for (let i = 0; i < field.count; i += 1) {
          field.state[i] = Math.max(0, field.state[i] - delta * 0.7);
        }
        chosen.forEach((index, i) => {
          field.state[index] = 1;
          /* Surface the cited shard out of the volume toward the claim. */
          const target = surfaced[i];
          const lift = 0.5 + 0.5 * Math.sin(t * 0.5 + i);
          field.dummy.position.copy(field.positions[index]).lerp(target, 0.82 + lift * 0.12);
          field.dummy.rotation.set(0, Math.sin(t * 0.2 + i) * 0.25, 0);
          field.dummy.scale.setScalar(2.1 * s);
          field.dummy.updateMatrix();
          field.mesh.setMatrixAt(index, field.dummy.matrix);

          const from = field.dummy.position;
          threadPoints[i * 6] = anchor.x + (i - (count - 1) / 2) * 2.2 * s;
          threadPoints[i * 6 + 1] = anchor.y;
          threadPoints[i * 6 + 2] = anchor.z;
          threadPoints[i * 6 + 3] = from.x;
          threadPoints[i * 6 + 4] = from.y;
          threadPoints[i * 6 + 5] = from.z;

          const travel = (t * 0.45 + i * 0.17) % 1;
          pips[i].position.set(
            THREE.MathUtils.lerp(threadPoints[i * 6], from.x, travel),
            THREE.MathUtils.lerp(threadPoints[i * 6 + 1], from.y, travel),
            THREE.MathUtils.lerp(threadPoints[i * 6 + 2], from.z, travel),
          );
          markers[i].object.position.set(from.x + 1.6 * s, from.y + 1.9 * s, from.z);
        });
        field.mesh.instanceMatrix.needsUpdate = true;
        threadGeo.attributes.position.needsUpdate = true;
        this.paintField();
      },
    };
  }

  /** The roadmap: a corridor running away, twelve stations along it. */
  device_corridor(stage) {
    const s = this.s;
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, stage.at[1] * s, stage.at[2] * s);

    /* The corridor runs past the last item, so the path reads as continuing
       rather than stopping where the copy does. */
    const length = (CORRIDOR.length + 40) * s;
    const halfWidth = 17 * s;
    const rails = [];
    for (const side of [-1, 1]) {
      for (const y of [-13, 13]) {
        rails.push(side * halfWidth, y * s, 4 * s, side * halfWidth, y * s, -length);
      }
    }
    for (let i = 0; i <= 22; i += 1) {
      const z = 4 * s - (i / 22) * (length + 4 * s);
      rails.push(-halfWidth, -13 * s, z, halfWidth, -13 * s, z);
      rails.push(-halfWidth, 13 * s, z, halfWidth, 13 * s, z);
    }
    group.add(this.line(rails, this.colors.structure, 0.8));

    /* One node per station, just off the axis, with a tick toward its label. */
    const nodeMat = this.glow(this.colors.accent, 0.9);
    const nodes = [];
    const ticks = [];
    for (let i = 0; i < CORRIDOR.stations; i += 1) {
      const x = -13.4 * s;
      const y = stationY(i) * s;
      const z = (-6 - i * STATION_STEP) * s;
      const node = new THREE.Mesh(this.geo.box, nodeMat);
      node.scale.setScalar(0.22 * s);
      node.position.set(x, y, z);
      group.add(node);
      nodes.push(node);
      ticks.push(x, y, z, x + 1.8 * s, y, z);
    }
    group.add(this.line(ticks, this.colors.accent, 0.4));
    this.scene.add(group);

    return {
      group,
      update: (t) => {
        nodes.forEach((node, i) => {
          node.scale.setScalar((0.18 + 0.05 * Math.sin(t * 0.8 - i * 0.45)) * s);
        });
      },
    };
  }

  /** The vantage point at the end: a horizon and nothing else. */
  device_overlook(stage) {
    const s = this.s;
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, stage.at[1] * s, stage.at[2] * s);
    const span = 70 * s;
    const points = [];
    for (let i = 0; i <= 10; i += 1) {
      const z = -(i / 10) * 120 * s;
      points.push(-span, -30 * s, z, span, -30 * s, z);
    }
    for (let i = -5; i <= 5; i += 1) {
      points.push(i * 14 * s, -30 * s, 0, i * 14 * s, -30 * s, -120 * s);
    }
    group.add(this.line(points, this.colors.structure, 0.42));
    this.scene.add(group);
    return { group, update: () => {} };
  }

  /**
   * Three volumes in space.
   *
   *   processes  agent / API / interface, with a signed link between the API
   *              and the agent. The API box is drawn hollow and faces outward:
   *              it is the one exposed to the internet and it holds no key.
   *   stores     three stores with one thread running straight through them.
   */
  device_volumes(stage) {
    const s = this.s;
    const stores = stage.mode === 'stores';
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, stage.at[1] * s, stage.at[2] * s);

    const size = [8.4 * s, 6.4 * s, 6.4 * s];
    const centres = [-15.6, 0, 15.6].map((x) => new THREE.Vector3(x * s, -6 * s, 0));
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

    let link = null;
    let pip = null;
    if (stores) {
      /* One id, threaded straight through all three stores. */
      const y = -6 * s;
      group.add(this.line([-26 * s, y, 0, 26 * s, y, 0], this.colors.accent, 0.8));
      pip = new THREE.Mesh(this.geo.dot, this.glow(this.colors.fg, 1));
      pip.scale.setScalar(0.16 * s);
      group.add(pip);
      link = { from: new THREE.Vector3(-26 * s, y, 0), to: new THREE.Vector3(26 * s, y, 0) };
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
    this.scene.add(group);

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

  /** The trust boundary, drawn as a real edge with a packet that expires on it. */
  device_edge(stage) {
    const s = this.s;
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, stage.at[1] * s, stage.at[2] * s);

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
    plane.scale.set(0.02 * s, 22 * s, 30 * s);
    plane.rotation.y = Math.PI / 2;
    plane.position.set(2 * s, -2 * s, 0);
    group.add(plane);

    const seam = [];
    for (let i = -11; i <= 11; i += 1) {
      seam.push(2 * s, i * s, -15 * s, 2 * s, i * s, 15 * s);
    }
    group.add(this.line(seam, this.colors.accent, 0.22));

    /* The exposed side: an open frame with nothing in it. */
    const exposed = this.wireBox([7.6 * s, 5.6 * s, 5.6 * s], this.colors.accent, 0.75);
    exposed.position.set(-7.4 * s, -2 * s, 0);
    group.add(exposed);

    /* The other side: the one holding the keys. */
    const vault = this.wireBox([7.6 * s, 5.6 * s, 5.6 * s], this.colors.structure, 0.7);
    vault.position.set(11.4 * s, -2 * s, 0);
    group.add(vault);
    const core = new THREE.Mesh(this.geo.box, this.glow(this.colors.accent, 0.55));
    core.scale.setScalar(1.9 * s);
    core.position.copy(vault.position);
    group.add(core);

    const packetMat = this.glow(this.colors.fg, 1);
    const packet = new THREE.Mesh(this.geo.box, packetMat);
    packet.scale.set(0.9 * s, 0.26 * s, 0.26 * s);
    group.add(packet);
    this.scene.add(group);

    const from = new THREE.Vector3(-7.4 * s, -2 * s, 0);
    const to = new THREE.Vector3(11.4 * s, -2 * s, 0);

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

  /** One variable picks the brain. The memory stays put. */
  device_swap(stage) {
    const s = this.s;
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, stage.at[1] * s, stage.at[2] * s);

    /* The base: the embedding store. It never moves. */
    const base = this.wireBox([13 * s, 3.6 * s, 7 * s], this.colors.structure, 0.72);
    base.position.set(0, -8 * s, 0);
    group.add(base);
    const grainMat = this.glow(this.colors.accent, 0.3);
    const grainBlock = new THREE.Mesh(this.geo.box, grainMat);
    grainBlock.scale.set(11.6 * s, 2.4 * s, 5.6 * s);
    grainBlock.position.copy(base.position);
    group.add(grainBlock);

    const socket = this.wireBox([7 * s, 0.1 * s, 7 * s], this.colors.accent, 0.6);
    socket.position.set(0, -5.9 * s, 0);
    group.add(socket);

    const headA = new THREE.Mesh(this.geo.box, this.glow(this.colors.accent, 0.8));
    headA.scale.set(5.6 * s, 3.4 * s, 5.6 * s);
    group.add(headA);
    const headB = new THREE.Mesh(this.geo.box, this.glow(this.colors.fg, 0.55));
    headB.scale.set(5.6 * s, 3.4 * s, 5.6 * s);
    group.add(headB);
    this.scene.add(group);

    return {
      group,
      update: (t) => {
        /* One head lifts out of the socket as the other drops in. */
        const cycle = (t * 0.16) % 1;
        const lift = Math.sin(cycle * Math.PI * 2);
        headA.position.set(0, (-3.4 + Math.max(0, lift) * 9) * s, 0);
        headB.position.set(0, (-3.4 + Math.max(0, -lift) * 9) * s, 0);
        headA.material.opacity = 0.8 - Math.max(0, lift) * 0.45;
        headB.material.opacity = 0.55 - Math.max(0, -lift) * 0.3;
      },
    };
  }

  /** Depth as nested shells: one search, two, six. */
  device_shells(stage) {
    const s = this.s;
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, (stage.at[1] - 1) * s, stage.at[2] * s);
    group.rotation.y = -0.35;

    const origin = new THREE.Mesh(this.geo.dot, this.glow(this.colors.fg, 1));
    origin.scale.setScalar(0.22 * s);
    group.add(origin);

    const radii = [5.5, 9.5, 14.5];
    const searches = [1, 2, 6];
    const shells = [];
    radii.forEach((radius, shellIndex) => {
      const material = this.glow(this.colors.accent, 0.5 - shellIndex * 0.1);
      for (const axis of ['x', 'y']) {
        const ring = new THREE.Mesh(this.geo.ring, material);
        ring.scale.setScalar(radius * s);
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
    this.scene.add(group);

    return {
      group,
      update: (t) => {
        shells.forEach((shell, shellIndex) => {
          shell.pips.forEach((pip, i) => {
            const angle = t * (0.3 + shellIndex * 0.08) + (i / shell.pips.length) * Math.PI * 2;
            pip.position.set(
              Math.cos(angle) * shell.radius * s,
              Math.sin(angle * 0.6 + shellIndex) * shell.radius * 0.34 * s,
              Math.sin(angle) * shell.radius * s,
            );
          });
        });
      },
    };
  }

  /** Live answering: tokens emitting along a line, a report building behind it. */
  device_stream(stage) {
    const s = this.s;
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, (stage.at[1] - 4) * s, stage.at[2] * s);

    const count = 44;
    const material = this.glow(this.colors.accent, 0.9);
    const ticks = new THREE.InstancedMesh(this.geo.box, material, count);
    ticks.frustumCulled = false;
    ticks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const dummy = new THREE.Object3D();
    const colour = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      dummy.position.set((-13 + (i / (count - 1)) * 26) * s, 0, 0);
      dummy.scale.set(0.07 * s, 0.9 * s, 0.07 * s);
      dummy.updateMatrix();
      ticks.setMatrixAt(i, dummy.matrix);
      ticks.setColorAt(i, this.colors.shard);
    }
    group.add(ticks);

    /* The queued report: blocks stacking away from the stream, in the dark. */
    const blockMat = this.glow(this.colors.structure, 0.8);
    const blocks = [];
    for (let i = 0; i < 6; i += 1) {
      const block = new THREE.Mesh(this.geo.box, blockMat.clone());
      this.disposables.push(block.material);
      this.fadables.push({ material: block.material, base: 0.8 });
      block.scale.set(6 * s, 0.5 * s, 3 * s);
      block.position.set(-1 * s, (-12 + i * 0.95) * s, -12 * s);
      group.add(block);
      blocks.push(block);
    }
    this.scene.add(group);

    return {
      group,
      update: (t) => {
        const head = (t * 0.33) % 1.25;
        for (let i = 0; i < count; i += 1) {
          const at = i / (count - 1);
          const on = at < head ? 1 : 0;
          colour.copy(this.colors.shard).lerp(this.colors.lit, on);
          ticks.setColorAt(i, colour);
          dummy.position.set((-13 + at * 26) * s, 0, 0);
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
    const group = new THREE.Group();
    group.position.set(stage.at[0] * s, (stage.at[1] - 11) * s, stage.at[2] * s);

    /* Built: a lattice that stands up on its own. */
    const lattice = new THREE.Group();
    for (let x = 0; x < 3; x += 1) {
      for (let y = 0; y < 3; y += 1) {
        const cell = this.wireBox([3.4 * s, 3.4 * s, 3.4 * s], this.colors.structure, 0.9);
        cell.position.set((x - 1) * 3.4 * s, (y - 1) * 3.4 * s, 0);
        lattice.add(cell);
      }
    }
    lattice.position.set(-13 * s, 0, 0);
    group.add(lattice);

    /* The scale, with no marks on it. One band is lit, and that is all we know. */
    const scaleStart = new THREE.Vector3(2 * s, 0, 0);
    const scaleEnd = new THREE.Vector3(24 * s, 0, 0);
    group.add(
      this.line(
        [scaleStart.x, scaleStart.y, 0, scaleEnd.x, scaleEnd.y, 0],
        this.colors.structure,
        0.9,
      ),
    );
    const band = new THREE.Mesh(this.geo.box, this.glow(this.colors.accent, 0.8));
    band.scale.set(1.8 * s, 3 * s, 0.06 * s);
    band.position.set(THREE.MathUtils.lerp(scaleStart.x, scaleEnd.x, 0.49), 0, 0);
    group.add(band);
    this.scene.add(group);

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
