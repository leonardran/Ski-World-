// Ski World — checkpoints along the run
//
// A line of gates down the run the skier drops in on. Passing the next gate
// remembers it as the last checkpoint, and a crash puts the skier back there
// instead of the summit.
import * as THREE from '../vendor/three.module.js';

const SAMPLE_STEP = 44;   // terrain samples between gates (~300 m of run)
const FIRST = 3;          // the drop-in sample, where the skier starts
const PASS_RADIUS = 16;   // metres from the gate centre that count as a pass

export class Checkpoints {
  constructor(scene, terrain, run = terrain.runs[0]) {
    this.scene = scene;
    this.terrain = terrain;
    this.run = run;
    this.gates = [];
    this.last = 0;
    this._build();
  }

  // checkpoint 0 is the drop-in point; every later gate is a checkpoint
  get count() { return this.gates.length - 1; }
  get passed() { return this.last; }

  _build() {
    const s = this.run.samples;
    const n = s.length;
    let last = FIRST;
    for (let i = FIRST; i < n - 1; i += SAMPLE_STEP) {
      this._add(s, i, i === FIRST);
      last = i;
    }
    // a finish gate at the bottom, unless the run is too short for one
    if (this.gates.length === 0) this._add(s, 0, true);
    else if (n - 1 - last > 20) this._add(s, n - 1, false);
  }

  _add(s, i, isStart) {
    const n = s.length;
    const a = s[Math.max(0, i - 2)];
    const b = s[Math.min(n - 1, i + 2)];
    const x = s[i][0];
    const z = s[i][1];
    const heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const gate = { index: this.gates.length, x, z, heading };
    this._gate(gate, isStart);
    this.gates.push(gate);
  }

  _gate(gate, isStart) {
    const y = this.terrain.heightAt(gate.x, gate.z);
    const group = new THREE.Group();
    group.position.set(gate.x, y - 0.15, gate.z);
    group.rotation.y = gate.heading;
    gate.group = group;

    const half = this.run.width * 0.42 + 1.5;
    const accent = isStart ? 0x2f9e52 : 0xff5a3c;
    const poleMat = new THREE.MeshStandardMaterial({
      color: isStart ? 0xf3f7fb : 0xff5a3c,
      roughness: 0.45,
      metalness: 0.3,
    });
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 2.8, 6);
    for (let side = -1; side <= 1; side += 2) {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(side * half, 1.4, 0);
      pole.castShadow = true;
      group.add(pole);
    }

    // the banner hangs above the skier's head: you ski under the gate
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(half * 2, 0.52, 0.09),
      new THREE.MeshStandardMaterial({
        color: accent,
        roughness: 0.55,
        emissive: new THREE.Color(accent),
        emissiveIntensity: 0.2,
      })
    );
    banner.position.y = 2.78;
    banner.castShadow = true;
    group.add(banner);
    gate.banner = banner;

    // a tall flag on the uphill pole, readable from up the mountain
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 5.4, 5), poleMat);
    mast.position.set(-half, 2.7, 0);
    group.add(mast);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.9),
      new THREE.MeshStandardMaterial({
        color: accent,
        roughness: 0.65,
        side: THREE.DoubleSide,
      })
    );
    flag.position.set(-half + 0.78, 4.65, 0);
    group.add(flag);
    gate.flag = flag;

    this.scene.add(group);
  }

  /* ------------------------------------------------------------ checkpoints */

  reset() {
    this.last = 0;
  }

  // the point a restart drops the skier back in at: the last gate passed
  spawn() {
    const g = this.gates[this.last] || this.gates[0];
    return { x: g.x, z: g.z, heading: g.heading };
  }

  // call every frame: returns the gate just passed, or null
  update(pos) {
    const next = this.gates[this.last + 1];
    if (!next) return null;
    const dx = pos.x - next.x;
    const dz = pos.z - next.z;
    if (dx * dx + dz * dz > PASS_RADIUS * PASS_RADIUS) return null;
    this.last = next.index;
    return { index: next.index, count: this.count };
  }
}
