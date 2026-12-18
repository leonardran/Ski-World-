// Ski World — the crowd on the mountain.
//
// The resort is not just the player: skiers of every standard are out on the
// pistes, carving their own lines at their own speeds, and small ski-school
// groups follow an instructor down the beginner slopes in single file. The
// freeriders steer around the player and around each other; the school keeps
// its line. Everyone follows the graded run, so the crowd reads as part of
// the mountain rather than as decoration.

import * as THREE from '../vendor/three.module.js';
import { makePerson, PALETTES } from './lifts/people.js';
import { clamp } from './terrain.js';

const FREERIDERS = 64;
const CHILD_SCALE = 0.72;
const RUN_WEIGHT = { green: 1.0, blue: 2.3, red: 1.6, black: 0.8 };

const tmpN = new THREE.Vector3();
const tmpF = new THREE.Vector3();
const tmpR = new THREE.Vector3();
const tmpM = new THREE.Matrix4();

function damp(a, b, lambda, dt) {
  return a + (b - a) * (1 - Math.exp(-lambda * dt));
}

function runStep(run) {
  const n = run.samples.length;
  return n > 1 ? run.length / (n - 1) : 7;
}

export class Crowd {
  constructor(scene, terrain, skier) {
    this.scene = scene;
    this.terrain = terrain;
    this.skier = skier;
    this.agents = [];
    this.groups = [];
    this.time = 0;
    this.count = 0;
    this.schoolCount = 0;
  }

  build() {
    const runs = this.terrain.runs.filter((r) => r.samples.length > 6);
    if (!runs.length) return;

    // Weight the crowd toward the blue and red pistes, as a real resort is.
    const pool = [];
    for (const run of runs) {
      const n = Math.max(1, Math.round((RUN_WEIGHT[run.diff] || 1) * 4));
      for (let i = 0; i < n; i++) pool.push(run);
    }

    for (let i = 0; i < FREERIDERS; i++) {
      this._freerider(pool[Math.floor(Math.random() * pool.length)]);
    }

    // Two beginner classes on the lower green run, where they can be seen
    // from the village and the chairlift, and a slightly older class on the
    // easy blue pitch.
    this._school('waldweg', 0.42, 5, -0.18, 2.8);
    this._school('waldweg', 0.63, 4, 0.22, 3.0);
    this._school('talabfahrt', 0.46, 5, -0.05, 3.2);
  }

  _makeSkier(palette, scale = 1) {
    const mesh = makePerson({ skiing: true, palette });
    mesh.scale.setScalar(scale);
    mesh.userData.crowd = true;
    this.scene.add(mesh);
    return mesh;
  }

  _freerider(run) {
    const n = run.samples.length;
    const skill = Math.random();
    const speed = 6 + skill * 9 + Math.random() * 2;
    const agent = {
      kind: 'freerider',
      run,
      step: runStep(run),
      i: 1 + Math.random() * Math.max(1, n - 8),
      speed,
      baseLat: (Math.random() * 2 - 1) * run.width * 0.26,
      lat: 0,
      phase: Math.random() * Math.PI * 2,
      weave: 0.12 + Math.random() * 0.2,
      mesh: this._makeSkier(PALETTES[Math.floor(Math.random() * PALETTES.length)]),
    };
    agent.lat = agent.baseLat;
    this.agents.push(agent);
    this._placeAgent(agent);
    this.count++;
  }

  // One instructor and a file of children, all following the same line at a
  // walking pace. The group loops over the lower section of the run so it
  // stays on the beginner slopes instead of vanishing up the mountain.
  _school(runId, startFrac, children, lateral, speed) {
    const run = this.terrain.runs.find((r) => r.id === runId);
    if (!run || run.samples.length < 12) return;
    const n = run.samples.length;
    const from = Math.floor(n * startFrac);
    const to = n - 1;
    const instructorPalette = {
      jacket: 0xffd23f,
      pants: 0x243140,
      helmet: 0x181b21,
      skin: 0xe0b18c,
    };
    const group = {
      kind: 'school',
      run,
      step: runStep(run),
      i: from,
      from,
      to,
      speed,
      lateral: lateral * run.width,
      children: [],
      members: [],
      phase: Math.random() * Math.PI * 2,
    };
    const instructor = this._makeSkier(instructorPalette, 1);
    instructor.userData.instructor = true;
    group.instructor = instructor;
    group.members.push({ mesh: instructor, lag: 0, scale: 1 });
    for (let k = 0; k < children; k++) {
      const palette = PALETTES[(k + 3) % PALETTES.length];
      const mesh = this._makeSkier(palette, CHILD_SCALE);
      mesh.userData.child = true;
      group.children.push(mesh);
      group.members.push({ mesh, lag: (k + 1) * 0.52, scale: CHILD_SCALE });
      this.schoolCount++;
    }
    this.schoolCount++;
    this.groups.push(group);
    this._placeGroup(group);
    this.count += group.children.length + 1;
  }

  /* ---------------------------------------------------------------- place */

  _placeMesh(mesh, x, z, heading, scale) {
    const n = this.terrain.normalAt(x, z, tmpN);
    const f = tmpF.set(Math.sin(heading), 0, Math.cos(heading));
    f.addScaledVector(n, -f.dot(n));
    if (f.lengthSq() < 1e-6) f.set(0, 0, 1);
    f.normalize();
    const r = tmpR.crossVectors(n, f).normalize();
    tmpM.makeBasis(r, n, f);
    mesh.quaternion.setFromRotationMatrix(tmpM);
    mesh.position.set(x, this.terrain.heightAt(x, z) + 0.02, z);
    mesh.scale.setScalar(scale);
  }

  _pathPoint(run, i) {
    const n = run.samples.length;
    const k = clamp(i, 0, n - 1.001);
    const idx = Math.min(n - 2, Math.floor(k));
    const t = k - idx;
    const a = run.samples[idx];
    const b = run.samples[idx + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    return {
      x: a[0] + dx * t,
      z: a[1] + dz * t,
      dirX: dx / len,
      dirZ: dz / len,
      heading: Math.atan2(dx, dz),
    };
  }

  _placeAgent(agent) {
    const p = this._pathPoint(agent.run, agent.i);
    const perpX = -p.dirZ;
    const perpZ = p.dirX;
    const x = p.x + perpX * agent.lat;
    const z = p.z + perpZ * agent.lat;
    this._placeMesh(agent.mesh, x, z, p.heading, 1);
    agent.x = x;
    agent.z = z;
    agent.heading = p.heading;
  }

  _placeGroup(group) {
    const p = this._pathPoint(group.run, group.i);
    const perpX = -p.dirZ;
    const perpZ = p.dirX;
    for (const member of group.members) {
      const i = Math.max(group.from, group.i - member.lag);
      const q = this._pathPoint(group.run, i);
      const x = q.x + perpX * group.lateral;
      const z = q.z + perpZ * group.lateral;
      this._placeMesh(member.mesh, x, z, p.heading, member.scale);
    }
  }

  /* -------------------------------------------------------------- simulate */

  update(dt) {
    this.time += dt;
    const player = this.skier.pos;
    const reach = 88;

    for (const agent of this.agents) {
      agent.i += (agent.speed * dt) / agent.step;
      const n = agent.run.samples.length;
      if (agent.i >= n - 1.5) {
        // A new lap from the top of the run.
        agent.i = 1 + Math.random() * 2;
        agent.baseLat = (Math.random() * 2 - 1) * agent.run.width * 0.26;
        agent.phase = Math.random() * Math.PI * 2;
      }

      const p = this._pathPoint(agent.run, agent.i);
      const perpX = -p.dirZ;
      const perpZ = p.dirX;
      const x = p.x + perpX * agent.lat;
      const z = p.z + perpZ * agent.lat;

      // Keep a polite distance from the player and from the next skier.
      let avoid = 0;
      const dxp = x - player.x;
      const dzp = z - player.z;
      const dp = Math.hypot(dxp, dzp);
      if (dp < 8) {
        const side = (dxp * perpX + dzp * perpZ) >= 0 ? 1 : -1;
        avoid += side * (8 - dp) * 0.22;
      }
      for (const other of this.agents) {
        if (other === agent) continue;
        const dx = x - other.x;
        const dz = z - other.z;
        if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
        const d = Math.hypot(dx, dz);
        if (d > 5.5 || d < 0.001) continue;
        const side = (dx * perpX + dz * perpZ) >= 0 ? 1 : -1;
        avoid += (side * (5.5 - d)) / 5.5;
      }

      const weave = Math.sin(this.time * 0.5 + agent.phase) * agent.weave;
      const desired = clamp(
        agent.baseLat + weave * agent.run.width + avoid * 2.4,
        -agent.run.width * 0.42,
        agent.run.width * 0.42
      );
      agent.lat = damp(agent.lat, desired, 2.2, dt);
      this._placeAgent(agent);
    }

    for (const group of this.groups) {
      group.i += (group.speed * dt) / group.step;
      if (group.i >= group.to) group.i = group.from;
      this._placeGroup(group);
    }
  }
}
