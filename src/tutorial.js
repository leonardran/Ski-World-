// Ski World — the ski school.
//
// A short course of four classes on the beginner slopes and the lift: glide
// and stop, link the first gates, hold a steady speed, and ride the Panorama
// Express to the mid station. Each class has a coach, a goal, a progress
// meter and a next class; the completed classes are remembered on the device.
//
// The school drives the existing skier: it places them at the lesson start,
// watches the speed, the line and the lift, and only advances when the goal
// is actually met. Nothing here changes the mountain; it just teaches it.

import * as THREE from '../vendor/three.module.js';
import { makePerson } from './lifts/people.js';
import { makeSignTexture } from './lifts/signs.js';

const STORAGE_KEY = 'skiworld.school.v1';
const XP_PER_CLASS = 60;

const tmpN = new THREE.Vector3();
const tmpF = new THREE.Vector3();
const tmpR = new THREE.Vector3();
const tmpM = new THREE.Matrix4();

const steel = new THREE.MeshStandardMaterial({ color: 0x3a4149, roughness: 0.5, metalness: 0.6 });

const COACH_PALETTE = {
  jacket: 0xffd23f,
  pants: 0x243140,
  helmet: 0x181b21,
  skin: 0xe0b18c,
};

const LESSONS = [
  {
    id: 'glide',
    title: 'Glide and stop',
    sub: 'Your first slide on the beginner slope.',
    start: 0.50,
    steps: [
      { goal: 'Push off and get moving', hint: 'W · push off', kind: 'glide' },
      { goal: 'Brake to a stop', hint: 'S · brake until you stop', kind: 'stop' },
      { goal: 'Turn across the slope', hint: 'A / D · edge and turn', kind: 'turn' },
    ],
  },
  {
    id: 'turns',
    title: 'First turns',
    sub: 'Link the gates down the green run.',
    start: 0.54,
    gates: [
      { at: 0.028, lat: -0.24, label: 'TURN LEFT' },
      { at: 0.055, lat: 0.24, label: 'TURN RIGHT' },
      { at: 0.082, lat: -0.20, label: 'TURN LEFT' },
    ],
    steps: [
      { goal: 'Pass the first gate', hint: 'A / D · steer through the gate', kind: 'gate', gate: 0 },
      { goal: 'Pass the second gate', hint: 'A / D · link the turn', kind: 'gate', gate: 1 },
      { goal: 'Pass the last gate', hint: 'A / D · finish the line', kind: 'gate', gate: 2 },
    ],
  },
  {
    id: 'control',
    title: 'In control',
    sub: 'Hold a steady speed and stop at the finish gate.',
    start: 0.58,
    finish: { at: 0.105, lat: 0, label: 'FINISH' },
    steps: [
      {
        goal: 'Stay under 22 km/h for 8 s, then pass the finish gate',
        hint: 'S · short turns keep the speed down',
        kind: 'control',
      },
    ],
  },
  {
    id: 'lift',
    title: 'Ride the Panorama Express',
    sub: 'Take the chair from the village to Panorama Mid.',
    start: 'lift',
    steps: [
      { goal: 'Queue at the Panorama Express base', hint: 'E · join the queue', kind: 'queue' },
      { goal: 'Ride up to Panorama Mid', hint: 'Sit back, the safety bar comes down', kind: 'ride' },
      { goal: 'Get off at Panorama Mid', hint: 'E · get off when the station arrives', kind: 'exit' },
    ],
  },
];

export class Tutorial {
  constructor(scene, terrain, skier, lift, callbacks = {}) {
    this.scene = scene;
    this.terrain = terrain;
    this.skier = skier;
    this.lift = lift;
    this.onComplete = callbacks.onComplete || null;
    this.onExit = callbacks.onExit || null;
    this.onFinish = callbacks.onFinish || null;

    this.lessons = LESSONS;
    this.index = 0;
    this.active = false;
    this.done = false;
    this.step = 0;
    this.time = 0;
    this.stepTime = 0;
    this.progress = 0;
    this.timer = 0;
    this.meter = 0;
    this.heading0 = null;
    this.warn = '';
    this.ui = null;
    this.sceneObjects = [];
    this.gates = [];
    this.finishGate = null;
    this.liftBase = null;
    this.liftMid = null;

    this.completed = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) this.completed = parsed.map(Boolean);
      }
    } catch (err) {
      void err;
    }
    for (let i = 0; i < this.lessons.length; i++) {
      if (typeof this.completed[i] !== 'boolean') this.completed[i] = false;
    }
  }

  /* ------------------------------------------------------------------ ui */

  initUi() {
    this.ui = {
      card: document.getElementById('ski-school'),
      kicker: document.getElementById('school-kicker'),
      title: document.getElementById('school-title'),
      sub: document.getElementById('school-sub'),
      step: document.getElementById('school-step'),
      goal: document.getElementById('school-goal'),
      meter: document.getElementById('school-meter-fill'),
      hint: document.getElementById('school-hint'),
      pips: document.getElementById('school-pips'),
      next: document.getElementById('school-next'),
      exit: document.getElementById('school-exit'),
    };
    if (!this.ui.card) return;
    if (this.ui.next) this.ui.next.addEventListener('click', () => this.advance());
    if (this.ui.exit) this.ui.exit.addEventListener('click', () => this.exit());
    this._hide();
  }

  _show() {
    if (this.ui && this.ui.card) this.ui.card.classList.add('on');
  }

  _hide() {
    if (this.ui && this.ui.card) this.ui.card.classList.remove('on');
  }

  _render() {
    const ui = this.ui;
    if (!ui) return;
    const lesson = this.lesson;
    if (!lesson) return;
    const n = this.lessons.length;
    ui.kicker.textContent = `Ski school · Class ${this.index + 1} of ${n}`;
    ui.title.textContent = lesson.title;
    ui.sub.textContent = lesson.sub;
    ui.step.textContent = this.done
      ? 'Class complete'
      : `Step ${this.step + 1} of ${lesson.steps.length}`;
    ui.goal.textContent = this.done
      ? `Class complete — +${XP_PER_CLASS} XP`
      : lesson.steps[this.step].goal;
    ui.hint.innerHTML = this.done ? 'Choose the next class below' : lesson.steps[this.step].hint;
    ui.pips.innerHTML = lesson.steps
      .map((s, i) => `<i class="${i < this.step || this.done ? 'done' : i === this.step ? 'on' : ''}"></i>`)
      .join('');
    if (ui.next) {
      ui.next.classList.toggle('show', this.done);
      ui.next.textContent = this.done
        ? (this.index < n - 1 ? 'Next class' : 'Free ski')
        : 'Next class';
    }
    if (ui.card) {
      ui.card.classList.toggle('done', this.done);
      ui.card.classList.add('on');
    }
    this._updateMeter();
  }

  _updateMeter() {
    if (!this.ui || !this.ui.meter) return;
    const v = Math.max(0, Math.min(1, this.done ? 1 : this.meter));
    this.ui.meter.style.width = `${Math.round(v * 100)}%`;
  }

  _hint(text) {
    if (!this.warn && text) {
      this.warn = text;
      if (this.ui && this.ui.hint) this.ui.hint.textContent = text;
    }
  }

  _clearWarn() {
    this.warn = '';
    if (this.ui && this.ui.hint && this.lesson) {
      this.ui.hint.innerHTML = this.done ? 'Choose the next class below' : this.lesson.steps[this.step].hint;
    }
  }

  /* --------------------------------------------------------------- lessons */

  startNext() {
    this.start(this.nextIndex());
  }

  nextIndex() {
    for (let i = 0; i < this.lessons.length; i++) {
      if (!this.completed[i]) return i;
    }
    return 0;
  }

  allComplete() {
    return this.completed.every(Boolean);
  }

  progressLabel() {
    const done = this.completed.filter(Boolean).length;
    if (done >= this.lessons.length) return 'All 4 classes done';
    return `Class ${this.nextIndex() + 1} of ${this.lessons.length}`;
  }

  start(index) {
    const i = Math.max(0, Math.min(this.lessons.length - 1, index));
    this.index = i;
    this.lesson = this.lessons[i];
    this.active = true;
    this.done = false;
    this.step = 0;
    this.stepTime = 0;
    this.progress = 0;
    this.timer = 0;
    this.meter = 0;
    this.warn = '';
    this.heading0 = null;
    this._clearScene();
    this._setupLesson();
    this._render();
    this._show();
  }

  restart() {
    if (!this.active) return;
    this.start(this.index);
  }

  advance() {
    if (!this.done) return;
    if (this.index < this.lessons.length - 1) {
      this.start(this.index + 1);
    } else {
      this.finish();
    }
  }

  exit() {
    if (!this.active) return;
    this.stop();
    this.onExit?.();
  }

  finish() {
    if (!this.active) return;
    this.stop();
    this.onFinish?.();
  }

  stop() {
    this.active = false;
    this.done = false;
    this._clearScene();
    this._hide();
  }

  _completeClass() {
    this.done = true;
    this.meter = 1;
    this.warn = '';
    const first = !this.completed[this.index];
    this.completed[this.index] = true;
    this._save();
    this._render();
    if (first) this.onComplete?.(this.lesson, this.index);
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.completed));
    } catch (err) {
      void err;
    }
  }

  _nextStep() {
    this.step++;
    this.stepTime = 0;
    this.progress = 0;
    this.timer = 0;
    this.meter = 0;
    this.heading0 = null;
    this._clearWarn();
    if (this.step >= this.lesson.steps.length) {
      this._completeClass();
      return;
    }
    this._render();
  }

  _runSpawn(frac) {
    const run = this.run;
    if (!run) return { x: 0, z: 0, heading: 0 };
    const n = run.samples.length;
    const i = Math.max(0, Math.min(n - 4, Math.round(frac * n)));
    const a = run.samples[i];
    const b = run.samples[Math.min(n - 1, i + 4)];
    const heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
    return { x: a[0], z: a[1], heading, i };
  }

  _runPoint(fraction, lateral) {
    const run = this.run;
    const n = run.samples.length;
    const i = Math.max(0, Math.min(n - 3, Math.round(fraction * n)));
    const a = run.samples[i];
    const b = run.samples[Math.min(n - 1, i + 3)];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const lat = lateral * run.width;
    return {
      x: a[0] + nx * lat,
      z: a[1] + nz * lat,
      heading: Math.atan2(dx, dz),
      y: this.terrain.heightAt(a[0] + nx * lat, a[1] + nz * lat),
    };
  }

  _setupLesson() {
    const lesson = this.lesson;
    this.run = this.terrain.runs.find((r) => r.id === 'waldweg') || this.terrain.runs[0];
    this.time = 0;
    this.stepTime = 0;

    if (lesson.start === 'lift') {
      this._setupLift();
      return;
    }

    const spawn = this._runSpawn(lesson.start);
    this.skier.reset(true, { x: spawn.x, z: spawn.z, heading: spawn.heading });
    this.skier.cameraSnap = true;

    const coachPoint = this._runPoint(lesson.start + 0.016, 0.34);
    this._buildCoach(coachPoint, coachPoint.heading + Math.PI);

    if (lesson.gates) {
      for (let i = 0; i < lesson.gates.length; i++) {
        const g = lesson.gates[i];
        const p = this._runPoint(lesson.start + g.at, g.lat);
        this._buildGate(p, i, g.label);
      }
    }
    if (lesson.finish) {
      const p = this._runPoint(lesson.start + lesson.finish.at, lesson.finish.lat);
      this._buildFinish(p, lesson.finish.label);
    }
  }

  _setupLift() {
    const cw = this.lift && this.lift.cableways.find((c) => c.line.type === 'chair');
    const base = cw ? cw.stations.find((st) => st.platform.id === 'chairbase') : null;
    if (!cw || !base) return;
    this.liftBase = base;
    this.liftMid = cw.stations.find((st) => st.platform.id === 'chairmid') || null;
    this.lift.abandon();
    const heading = Math.atan2(cw.dir.x, cw.dir.z);
    this.skier.reset(true, { x: base.boarding.x, z: base.boarding.z, heading });
    this.skier.cameraSnap = true;
    const side = new THREE.Vector3().copy(base.boarding).addScaledVector(cw.perp, 8);
    this._buildCoach({ x: side.x, z: side.z, y: this.terrain.heightAt(side.x, side.z), heading: heading + Math.PI });
  }

  /* ---------------------------------------------------------------- props */

  _add(obj) {
    this.scene.add(obj);
    this.sceneObjects.push(obj);
    return obj;
  }

  _placeMesh(mesh, x, z, y, heading) {
    const n = this.terrain.normalAt(x, z, tmpN);
    const f = tmpF.set(Math.sin(heading), 0, Math.cos(heading));
    f.addScaledVector(n, -f.dot(n));
    if (f.lengthSq() < 1e-6) f.set(0, 0, 1);
    f.normalize();
    const r = tmpR.crossVectors(n, f).normalize();
    tmpM.makeBasis(r, n, f);
    mesh.quaternion.setFromRotationMatrix(tmpM);
    mesh.position.set(x, y + 0.03, z);
  }

  _buildCoach(point, heading) {
    const coach = makePerson({ skiing: true, palette: COACH_PALETTE });
    coach.castShadow = true;
    this._placeMesh(coach, point.x, point.z, point.y ?? this.terrain.heightAt(point.x, point.z), heading);
    this._add(coach);

    const flag = new THREE.Group();
    flag.position.set(point.x, this.terrain.heightAt(point.x, point.z), point.z);
    flag.rotation.y = heading;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.2, 6), steel);
    pole.position.y = 1.6;
    flag.add(pole);
    const tex = makeSignTexture({
      title: 'SKI SCHOOL',
      subtitle: 'ALPINE CLASS',
      detail: 'LISTEN · LEARN · SKI',
      color: 0x2f8f5b,
      accent: '#ffffff',
    });
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.62),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    board.position.set(0, 3.0, 0);
    board.rotation.y = 0.15;
    flag.add(board);
    this._add(flag);
  }

  _buildGate(point, index, label) {
    const group = new THREE.Group();
    group.position.set(point.x, point.y, point.z);
    group.rotation.y = point.heading;
    const poleGeo = new THREE.CylinderGeometry(0.065, 0.085, 2.5, 6);
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(poleGeo, steel);
      pole.position.set(side * 4.0, 1.25, 0);
      pole.castShadow = true;
      group.add(pole);
    }
    const tex = makeSignTexture({
      title: label || 'GATE',
      subtitle: `GATE ${index + 1}`,
      detail: 'SKI SCHOOL',
      color: 0xff6a2a,
      accent: '#ffffff',
    });
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 0.9),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    board.position.set(0, 2.3, 0);
    group.add(board);
    this._add(group);
    this.gates.push({ x: point.x, z: point.z, passed: false, group });
  }

  _buildFinish(point, label) {
    const group = new THREE.Group();
    group.position.set(point.x, point.y, point.z);
    group.rotation.y = point.heading;
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 2.8, 6);
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(poleGeo, steel);
      pole.position.set(side * 4.4, 1.4, 0);
      pole.castShadow = true;
      group.add(pole);
    }
    const tex = makeSignTexture({
      title: label || 'FINISH',
      subtitle: 'SKI SCHOOL',
      detail: 'CLASS COMPLETE',
      color: 0x2f8f5b,
      accent: '#ffffff',
    });
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(8.4, 1.0),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    board.position.set(0, 2.55, 0);
    group.add(board);
    this._add(group);
    this.finishGate = { x: point.x, z: point.z, passed: false, group };
  }

  _clearScene() {
    for (const obj of this.sceneObjects) this.scene.remove(obj);
    this.sceneObjects = [];
    this.gates = [];
    this.finishGate = null;
  }

  /* --------------------------------------------------------------- update */

  update(dt, skier, lift) {
    if (!this.active || this.done) return;
    this.time += dt;
    this.stepTime += dt;
    const step = this.lesson.steps[this.step];
    if (!step) return;

    const speed = skier.speedKmh;
    const dist = (p) => Math.hypot(skier.pos.x - p.x, skier.pos.z - p.z);

    if (step.kind === 'glide') {
      if (speed > 8 && !skier.walking) this.progress += dt;
      else this.progress = Math.max(0, this.progress - dt * 0.5);
      this.meter = this.progress / 1.1;
      if (this.progress > 1.1) this._nextStep();
    } else if (step.kind === 'stop') {
      if (speed < 2 && skier.grounded) this.progress += dt;
      else this.progress = Math.max(0, this.progress - dt * 0.4);
      this.meter = this.progress / 0.65;
      if (this.progress > 0.65) this._nextStep();
    } else if (step.kind === 'turn') {
      if (this.heading0 === null) this.heading0 = skier.heading;
      let delta = skier.heading - this.heading0;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      this.meter = Math.min(1, Math.abs(delta) / 0.55);
      if (Math.abs(delta) > 0.55 && speed > 4) this._nextStep();
    } else if (step.kind === 'gate') {
      const gate = this.gates[step.gate];
      if (gate) {
        const d = dist(gate);
        this.meter = Math.max(0, 1 - d / 22);
        if (d < 6.2) {
          gate.passed = true;
          this._nextStep();
        }
      }
    } else if (step.kind === 'control') {
      if (speed > 22) {
        this.timer = Math.max(0, this.timer - dt * 1.6);
        this._hint('Too fast — brake with S and take short turns');
      } else {
        this.timer += dt;
        this._clearWarn();
      }
      this.meter = Math.min(1, this.timer / 8);
      if (this.timer >= 8 && this.finishGate && dist(this.finishGate) < 6.4) {
        this._nextStep();
      }
    } else if (step.kind === 'queue') {
      const s = lift ? lift.player.state : 'ski';
      if (s === 'queue' || s === 'ride') this._nextStep();
    } else if (step.kind === 'ride') {
      const s = lift ? lift.player.state : 'ski';
      if (s === 'ride' && lift.player.cabin && this.liftMid) {
        const L = lift.player.cabin.cableway.loop.totalLength;
        const d = (this.liftMid.s - lift.player.cabin.s + L) % L;
        this.meter = Math.max(0, Math.min(1, 1 - d / Math.max(1, this.liftMid.s)));
        if (d < 55) this._nextStep();
      } else if (s !== 'ride') {
        this.meter = 0;
      }
    } else if (step.kind === 'exit') {
      const s = lift ? lift.player.state : 'ski';
      if (s === 'ski' && this.liftMid && dist(this.liftMid.exitPoint) < 55) {
        this._nextStep();
      } else if (s === 'ride') {
        this._hint('Get off at Panorama Mid — press E');
      }
    }

    this._updateMeter();
  }
}
