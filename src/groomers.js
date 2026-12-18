// Ski World — the piste machines.
//
// Four orange snowcats work the groomed runs: a wide blade at the front, a
// tiller at the back, amber beacons, headlights and a plume of snow behind.
// As each one drives its run it calls SnowField.groomAt, so the surface under
// the blade is reset to fresh corduroy after a snowfall — and after the piste
// has been skied or rained on — and the shader shows the smoother snow.

import * as THREE from '../vendor/three.module.js';
import { clamp, lerp } from './terrain.js';

// Where each machine works. `u` is its start along the run, `dir` 1 downhill /
// -1 uphill, and it shuttles back and forth when it reaches an end.
const ROUTES = [
  { run: 'panorama', u: 0.12, dir: 1, speed: 4.2, phase: 0.0 },
  { run: 'nordhang', u: 0.72, dir: -1, speed: 3.4, phase: 1.7 },
  { run: 'sonnenhang', u: 0.36, dir: 1, speed: 3.8, phase: 3.2 },
  { run: 'waldweg', u: 0.58, dir: -1, speed: 3.2, phase: 4.6 },
];

const MACHINE_ORANGE = 0xe3641c;

export class GroomingFleet {
  constructor(scene, terrain, snow) {
    this.scene = scene;
    this.terrain = terrain;
    this.snow = snow;
    this.machines = [];
    this.time = 0;
    this.root = null;
    this._p = new THREE.Vector3();
    this._tan = new THREE.Vector3();
  }

  build() {
    this.root = new THREE.Group();
    this.root.name = 'piste-machines';

    this.materials = {
      orange: new THREE.MeshStandardMaterial({
        color: MACHINE_ORANGE, roughness: 0.52, metalness: 0.22,
        emissive: 0x2a0b02, emissiveIntensity: 0.4,
      }),
      orangeDark: new THREE.MeshStandardMaterial({
        color: 0xa94212, roughness: 0.62, metalness: 0.2,
      }),
      tread: new THREE.MeshStandardMaterial({
        color: 0x191d22, roughness: 0.9, metalness: 0.15,
      }),
      treadEdge: new THREE.MeshStandardMaterial({
        color: 0x343a41, roughness: 0.72, metalness: 0.35,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: 0x8b949c, roughness: 0.42, metalness: 0.78,
      }),
      dark: new THREE.MeshStandardMaterial({
        color: 0x23282e, roughness: 0.78, metalness: 0.2,
      }),
      glass: new THREE.MeshStandardMaterial({
        color: 0x1a2a38, roughness: 0.16, metalness: 0.55,
        emissive: 0x07131e, emissiveIntensity: 0.7,
      }),
      blade: new THREE.MeshStandardMaterial({
        color: 0xf0bf32, roughness: 0.48, metalness: 0.45,
        emissive: 0x201600, emissiveIntensity: 0.3,
      }),
      white: new THREE.MeshStandardMaterial({
        color: 0xf2f6fa, roughness: 0.5, metalness: 0.06,
      }),
      headlight: new THREE.MeshStandardMaterial({
        color: 0xfff6da, emissive: 0xfff0bf, emissiveIntensity: 2.2,
        roughness: 0.25, metalness: 0.1,
      }),
      red: new THREE.MeshStandardMaterial({
        color: 0xd43224, emissive: 0x4b0804, emissiveIntensity: 0.5,
        roughness: 0.45,
      }),
    };

    this.plumeTexture = this._makePlumeTexture();

    for (const route of ROUTES) {
      const run = this.terrain.runs.find((r) => r.id === route.run);
      if (!run || !run.samples || run.samples.length < 8) continue;

      const machine = this._buildMachine();
      const s = run.length * clamp(route.u, 0.02, 0.98);
      machine.run = run;
      machine.length = run.length;
      machine.s = s;
      machine.dir = route.dir;
      machine.speed = route.speed;
      machine.phase = route.phase;
      machine.groomAcc = 1.1;
      machine.x = 0;
      machine.z = 0;
      this.root.add(machine.group);
      this._place(machine, 0, false);
      this.machines.push(machine);
    }

    this.scene.add(this.root);
  }

  /* ------------------------------------------------------------ machine */

  _box(parent, w, h, d, x, y, z, material, rx = 0, ry = 0, rz = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  _buildMachine() {
    const m = this.materials;
    const group = new THREE.Group();
    group.name = 'piste-machine';

    // Tracks: two low, wide belts with lugs, plus rounded end wheels.
    for (const side of [-1, 1]) {
      this._box(group, 0.68, 0.46, 3.24, side * 0.74, 0.27, 0, m.tread);
      const front = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.25, 0.68, 10),
        m.treadEdge
      );
      front.rotation.z = Math.PI / 2;
      front.position.set(side * 0.74, 0.27, 1.62);
      front.castShadow = true;
      group.add(front);
      const rear = front.clone();
      rear.position.z = -1.62;
      group.add(rear);

      for (let i = 0; i < 9; i++) {
        this._box(group, 0.7, 0.06, 0.17, side * 0.74, 0.51, -1.3 + i * 0.325, m.treadEdge);
      }

      // Steel fender over the top of the track.
      this._box(group, 0.76, 0.07, 3.1, side * 0.74, 0.55, 0, m.dark);
    }

    // Chassis and engine hood.
    this._box(group, 1.64, 0.5, 2.55, 0, 0.65, 0, m.orange);
    this._box(group, 1.56, 0.3, 0.95, 0, 0.94, 0.76, m.orange);
    this._box(group, 1.5, 0.14, 0.5, 0, 1.1, 0.95, m.orangeDark);

    // White waistline stripes down both flanks.
    for (const side of [-1, 1]) {
      this._box(group, 0.035, 0.18, 1.9, side * 0.831, 0.72, -0.05, m.white);
      this._box(group, 0.035, 0.06, 1.9, side * 0.833, 0.57, -0.05, m.orangeDark);
    }

    // Cab: orange shell, white roof, dark glazing.
    this._box(group, 1.4, 1.0, 1.2, 0, 1.28, -0.28, m.orange);
    this._box(group, 1.5, 0.08, 1.3, 0, 1.82, -0.28, m.white);
    this._box(group, 1.2, 0.6, 0.06, 0, 1.45, 0.34, m.glass, -0.13);
    for (const side of [-1, 1]) {
      this._box(group, 0.055, 0.58, 0.76, side * 0.71, 1.4, -0.28, m.glass);
      this._box(group, 0.04, 0.06, 0.76, side * 0.73, 1.1, -0.28, m.dark);
      // Door handle.
      this._box(group, 0.03, 0.035, 0.2, side * 0.72, 1.18, 0.05, m.dark);
    }
    this._box(group, 1.05, 0.5, 0.055, 0, 1.42, -0.88, m.glass);

    // Roof marker lights and an exhaust stack.
    for (const side of [-1, 1]) {
      this._box(group, 0.1, 0.07, 0.1, side * 0.5, 1.87, 0.26, m.headlight);
    }
    const exhaust = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.07, 0.6, 7),
      m.steel
    );
    exhaust.position.set(-0.48, 2.08, -0.72);
    exhaust.castShadow = true;
    group.add(exhaust);

    // Blade: a curved yellow plough, with a steel cutting edge and arms.
    const blade = new THREE.Group();
    blade.position.set(0, 0.42, 1.62);
    group.add(blade);
    this._box(blade, 1.2, 0.7, 0.12, 0, 0.3, 0, m.blade, 0.14);
    for (const side of [-1, 1]) {
      this._box(blade, 0.72, 0.7, 0.12, side * 0.88, 0.3, 0.09, m.blade, 0.14, -side * 0.24);
    }
    this._box(blade, 2.25, 0.055, 0.18, 0, -0.06, 0.01, m.steel);
    for (const side of [-1, 1]) {
      this._box(group, 0.12, 0.12, 1.05, side * 0.58, 0.68, 1.04, m.steel, 0.24);
      this._box(group, 0.14, 0.04, 0.18, side * 0.58, 0.84, 1.54, m.orangeDark);
    }

    // Tiller at the rear: a box of teeth and a spinning roller.
    const tiller = new THREE.Group();
    tiller.position.set(0, 0.34, -1.48);
    group.add(tiller);
    this._box(tiller, 1.85, 0.25, 0.5, 0, 0.24, 0, m.dark);
    this._box(tiller, 1.7, 0.08, 0.34, 0, 0.14, 0, m.treadEdge);
    const roller = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.23, 1.86, 12),
      m.steel
    );
    roller.rotation.z = Math.PI / 2;
    roller.position.set(0, -0.06, -0.08);
    roller.castShadow = true;
    tiller.add(roller);

    // Rear hazard lamps.
    for (const side of [-1, 1]) {
      this._box(group, 0.16, 0.1, 0.05, side * 0.5, 0.62, -1.57, m.red);
    }

    // Headlights.
    for (const side of [-1, 1]) {
      this._box(group, 0.22, 0.15, 0.07, side * 0.46, 0.84, 1.58, m.headlight);
    }

    // Amber beacons on the cab roof.
    const beaconMats = [];
    for (const side of [-0.42, 0.42]) {
      this._box(group, 0.07, 0.12, 0.07, side, 1.9, -0.28, m.dark);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffa21c,
        emissive: 0xff7300,
        emissiveIntensity: 2.0,
        roughness: 0.26,
        metalness: 0.1,
      });
      beaconMats.push(mat);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), mat);
      beacon.position.set(side, 2.0, -0.28);
      group.add(beacon);
    }
    const beaconLight = new THREE.PointLight(0xff8a1a, 3.0, 22, 2);
    beaconLight.position.set(0, 2.05, -0.28);
    group.add(beaconLight);

    // A soft snow plume behind the tiller.
    const plumeMat = new THREE.SpriteMaterial({
      map: this.plumeTexture,
      color: 0xf4faff,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const plume = new THREE.Sprite(plumeMat);
    plume.position.set(0, 0.7, -2.0);
    plume.scale.set(2.4, 1.1, 1);
    group.add(plume);

    // A real pistenbully is about 2.8 m wide and 6 m long. The rig is modelled
    // compactly, so scale the whole machine up to that footprint.
    group.scale.setScalar(1.7);

    return { group, beaconMats, beaconLight, tiller, roller, plume, plumeMat, blade };
  }

  _makePlumeTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.5, 'rgba(240,248,255,0.35)');
    g.addColorStop(1, 'rgba(240,248,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ------------------------------------------------------------- motion */

  _place(machine, dt, groom = true) {
    const run = machine.run;
    const samples = run.samples;
    const t = clamp(machine.length > 0 ? machine.s / machine.length : 0, 0, 1);
    const f = t * (samples.length - 1);
    const i = clamp(Math.floor(f), 0, samples.length - 2);
    const frac = f - i;
    const a = samples[i];
    const b = samples[i + 1];
    const x = lerp(a[0], b[0], frac);
    const z = lerp(a[1], b[1], frac);

    let tx = b[0] - a[0];
    let tz = b[1] - a[1];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;

    const y = this.terrain.heightAt(x, z) + 0.04;
    machine.group.position.set(x, y, z);
    machine.group.rotation.y = Math.atan2(tx * machine.dir, tz * machine.dir);
    machine.x = x;
    machine.z = z;

    if (!groom || !this.snow) return;
    machine.groomAcc += machine.speed * dt;
    while (machine.groomAcc > 2.2) {
      machine.groomAcc -= 2.2;
      this.snow.groomAt(x, z, 7.4);
    }
  }

  update(dt) {
    if (!dt) return;
    this.time += dt;

    for (const machine of this.machines) {
      machine.s += machine.dir * machine.speed * dt;
      if (machine.s >= machine.length) {
        machine.s = machine.length;
        machine.dir = -1;
      } else if (machine.s <= 0) {
        machine.s = 0;
        machine.dir = 1;
      }
      this._place(machine, dt);

      // Beacons flash and the tiller turns while the machine works.
      const pulse = 0.75 + 0.25 * Math.sin(this.time * 7.5 + machine.phase);
      for (const mat of machine.beaconMats) mat.emissiveIntensity = 1.2 + pulse * 1.8;
      machine.beaconLight.intensity = 1.7 + pulse * 2.3;
      machine.roller.rotation.x += dt * 5.5;
      machine.blade.position.y = 0.42 + Math.sin(this.time * 2.2 + machine.phase) * 0.018;
      machine.plumeMat.opacity = 0.14 + pulse * 0.1;
      machine.plume.scale.set(
        2.2 + pulse * 0.4,
        1.0 + pulse * 0.18,
        1
      );
    }
  }
}
