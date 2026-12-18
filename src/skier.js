// Ski World — the skier: rig, carving physics, cameras, crashes
import * as THREE from '../vendor/three.module.js';
import { HALF, clamp } from './terrain.js';

const X_AXIS = new THREE.Vector3(1, 0, 0);

const GROOMED = { friction: 0.05, grip: 8.5, drag: 0.0044 };
const POWDER = { friction: 0.145, grip: 4.3, drag: 0.0068 };

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

const SPRAY_VERT = `
attribute float aSize;
attribute float aAlpha;
varying float vAlpha;
void main() {
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (420.0 / max(1.0, -mv.z));
  gl_Position = projectionMatrix * mv;
}
`;

const SPRAY_FRAG = `
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.12, d) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.97, 0.985, 1.0, a);
}
`;

class Spray {
  constructor(scene) {
    this.count = 280;
    this.pos = new Float32Array(this.count * 3);
    this.vel = new Float32Array(this.count * 3);
    this.life = new Float32Array(this.count);
    this.maxLife = new Float32Array(this.count);
    this.size = new Float32Array(this.count);
    this.alpha = new Float32Array(this.count);
    this.cursor = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setDrawRange(0, 0);

    const mat = new THREE.ShaderMaterial({
      vertexShader: SPRAY_VERT,
      fragmentShader: SPRAY_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
    this.geo = geo;
    this.alive = 0;
  }

  emit(x, y, z, vx, vy, vz, size) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.maxLife[i] = 0.55 + Math.random() * 0.5;
    this.life[i] = this.maxLife[i];
    this.size[i] = size;
  }

  update(dt) {
    let alive = 0;
    const p = this.pos, v = this.vel, life = this.life, size = this.size, alpha = this.alpha;
    for (let i = 0; i < this.count; i++) {
      if (life[i] <= 0) { alpha[i] = 0; continue; }
      life[i] -= dt;
      if (life[i] <= 0) { alpha[i] = 0; continue; }
      v[i * 3 + 1] -= 7 * dt;
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
      const f = life[i] / this.maxLife[i];
      alpha[i] = f * 0.75;
      size[i] *= 1 + 0.9 * dt;
      alive++;
    }
    this.alive = alive;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.setDrawRange(0, alive > 0 ? this.count : 0);
  }
}

export class Skier {
  constructor(scene, terrain, world) {
    this.scene = scene;
    this.terrain = terrain;
    this.world = world;
    this.spray = new Spray(scene);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.heading = 0;
    this.lean = 0;
    this.tuck = 0;
    this.brakeAmt = 0;
    this.grounded = true;
    this.airTime = 0;
    this.jumping = false;    // true while a pop of our own skis is in the air
    this.crashed = false;
    this.crashTime = 0;
    this.crashReason = '';
    this.cameraMode = 0;
    this.time = 0;
    this.vLateral = 0;
    this.surface = 'groomed';
    this.snow = null;        // SnowField, set by the boot once the snow is built
    this.snowState = null;   // the surface sampled under the skis this frame
    this.trickSpin = 0;      // how far the skis have come round in the air
    this.trickFlip = 0;      // how far they have been flipped over
    this.grab = 0;           // 0..1, hands down on the ski in the air
    this.grabKind = null;    // indy, mute or tail
    this.walking = false;    // off the skis on ground that takes you nowhere
    this.walkPhase = 0;
    this.gear = { grip: 1, powder: 1, drag: 1 };   // what the shop kit does

    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();

    // scratch
    this._n = new THREE.Vector3();
    this._f = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._lat = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._desired = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._v0 = new THREE.Vector3();
    this._v1 = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._m = new THREE.Matrix4();

    this._buildRig();
    this.pos.set(0, 0, 0);
    this.camPos.set(0, 0, 0);
    this.camLook.set(0, 0, 0);
    this.cameraSnap = true;
  }

  /* ---------------------------------------------------------------- rig */

  _mat(color, roughness = 0.7, metalness = 0.05, emissive = null) {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = 0.35; }
    return m;
  }

  _box(w, h, d, mat, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    return mesh;
  }

  _cyl(rt, rb, h, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 8), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    return mesh;
  }

  _sphere(r, mat, x, y, z, sx = 1, sy = 1, sz = 1) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    return mesh;
  }

  _skiShapeGeo() {
    if (this._skiGeometry) return this._skiGeometry;
    const shape = new THREE.Shape();
    shape.moveTo(-0.044, -0.72);
    shape.quadraticCurveTo(-0.064, -0.32, -0.05, 0.04);
    shape.quadraticCurveTo(-0.07, 0.5, -0.03, 0.74);
    shape.lineTo(0.03, 0.74);
    shape.quadraticCurveTo(0.07, 0.5, 0.05, 0.04);
    shape.quadraticCurveTo(0.064, -0.32, 0.044, -0.72);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelSize: 0.003,
      bevelThickness: 0.002,
      bevelSegments: 1,
      steps: 1,
      curveSegments: 10,
    });
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI);
    geo.translate(0, 0.024, 0);
    this._skiGeometry = geo;
    return geo;
  }

  _ski(mat) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(this._skiShapeGeo(), mat);
    body.castShadow = true;
    g.add(body);

    const steel = this._mat(0x8f9aa3, 0.3, 0.8);
    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.014, 1.26), steel);
      edge.position.set(side * 0.047, 0.026, -0.02);
      edge.castShadow = true;
      g.add(edge);
    }

    const dark = this._mat(0x14161a, 0.5);
    const binding = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.05, 0.23), dark);
    binding.position.set(0, 0.045, -0.03);
    binding.castShadow = true;
    g.add(binding);
    const toe = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.07), dark);
    toe.position.set(0, 0.06, 0.09);
    g.add(toe);
    const heel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), dark);
    heel.position.set(0, 0.07, -0.15);
    g.add(heel);

    // A shaped tip curling up out of the snow.
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.014, 0.22), mat);
    tip.position.set(0, 0.04, 0.82);
    tip.rotation.x = -0.36;
    tip.castShadow = true;
    g.add(tip);

    return g;
  }

  _buildRig() {
    const jacket = this._mat(0xd9472f, 0.62);
    const pants = this._mat(0x243140, 0.72);
    const helmet = this._mat(0xf3f6fa, 0.35, 0.05);
    const goggles = this._mat(0x1d1f24, 0.15, 0.35, 0x6cc8ff);
    const boots = this._mat(0x1a1d23, 0.55);
    const poles = this._mat(0x9aa3ab, 0.35, 0.8);
    const skin = this._mat(0xd9a382, 0.8);
    const dark = this._mat(0x20242b, 0.6);
    const white = this._mat(0xf2f6fa, 0.55);
    this.jacketMat = jacket;
    this.gogglesMat = goggles;
    this.pantsMat = pants;
    this.helmetMat = helmet;
    this.bootsMat = boots;

    this.root = new THREE.Group();
    this.leanGroup = new THREE.Group();
    this.root.add(this.leanGroup);

    // Legs: thigh, knee, shin and a shaped boot, all under one hip pivot so
    // the crouch and the walk still swing the whole leg.
    const buildLeg = (side) => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.15, 0.86, 0);
      leg.add(this._cyl(0.082, 0.065, 0.34, pants, 0, -0.17, 0));
      leg.add(this._sphere(0.068, pants, 0, -0.35, 0.005));
      leg.add(this._cyl(0.062, 0.048, 0.3, pants, 0, -0.51, 0.02, 0.04));
      const stripe = this._box(0.01, 0.18, 0.045, this._mat(0x364454, 0.7), side * 0.076, -0.23, 0.02);
      leg.add(stripe);
      const boot = this._box(0.14, 0.2, 0.32, boots, 0, -0.68, 0.04);
      const toe = this._box(0.14, 0.1, 0.1, boots, 0, -0.73, 0.19);
      const heel = this._box(0.14, 0.12, 0.08, boots, 0, -0.72, -0.1);
      const buckle = this._box(0.145, 0.02, 0.05, white, 0, -0.7, 0.1);
      leg.add(boot, toe, heel, buckle);
      return leg;
    };
    this.legL = buildLeg(-1);
    this.legR = buildLeg(1);
    this.leanGroup.add(this.legL, this.legR);

    // Torso and hips.
    this.upper = new THREE.Group();
    this.upper.position.y = 0.92;
    this.leanGroup.add(this.upper);

    this.upper.add(this._sphere(0.155, pants, 0, 0, 0, 0.95, 0.6, 0.78));
    const hem = this._cyl(0.18, 0.155, 0.08, jacket, 0, 0.1, 0);
    hem.scale.z = 0.72;
    this.upper.add(hem);
    const torso = this._cyl(0.205, 0.16, 0.5, jacket, 0, 0.3, 0);
    torso.scale.z = 0.7;
    this.upper.add(torso);
    this.upper.add(this._sphere(0.2, jacket, 0, 0.5, 0.01, 1.02, 0.72, 0.76));
    for (const side of [-1, 1]) {
      this.upper.add(this._sphere(0.055, jacket, side * 0.235, 0.52, 0, 1, 0.9, 0.9));
    }
    this.upper.add(this._cyl(0.15, 0.17, 0.09, this._mat(0xb63a26, 0.7), 0, 0.62, 0));
    this.upper.add(this._box(0.035, 0.2, 0.02, white, 0, 0.36, 0.176));
    this.upper.add(this._box(0.016, 0.3, 0.018, this._mat(0x2b3038, 0.5), 0, 0.35, 0.19));

    // Head: face, jaw, ears, nose, helmet and goggles on a strap.
    this.head = new THREE.Group();
    this.head.position.y = 0.78;
    this.upper.add(this.head);
    this.head.add(this._cyl(0.06, 0.072, 0.1, skin, 0, -0.06, 0));
    this.head.add(this._sphere(0.13, skin, 0, 0.02, 0.005, 1, 1.03, 0.95));
    this.head.add(this._sphere(0.105, skin, 0, -0.025, 0.03, 0.82, 0.66, 0.78));
    this.head.add(this._sphere(0.082, skin, 0, -0.085, 0.035, 0.82, 0.52, 0.7));
    this.head.add(this._sphere(0.025, skin, 0, 0.005, 0.132));
    for (const side of [-1, 1]) {
      this.head.add(this._sphere(0.035, skin, side * 0.125, 0.02, 0, 0.7, 1, 0.8));
    }
    const helmetMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      helmet
    );
    helmetMesh.position.set(0, 0.07, 0);
    helmetMesh.scale.set(1.02, 0.95, 1.05);
    helmetMesh.castShadow = true;
    this.head.add(helmetMesh);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.012, 6, 18), dark);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = -0.005;
    rim.castShadow = true;
    this.head.add(rim);
    this.head.add(this._box(0.215, 0.055, 0.06, goggles, 0, 0.02, 0.128));
    this.head.add(this._box(0.25, 0.028, 0.026, dark, 0, 0.03, 0.04));
    for (const side of [-1, 1]) {
      this.head.add(this._sphere(0.04, dark, side * 0.142, 0.0, 0.0, 0.65, 1, 0.85));
      this.head.add(this._box(0.04, 0.012, 0.12, dark, side * 0.07, 0.18, -0.01));
    }

    // Arms: shoulder, upper arm, elbow, forearm and glove.
    const buildArm = (side) => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.28, 0.53, 0);
      arm.rotation.z = side * -0.16;
      arm.add(this._sphere(0.058, jacket, 0, 0.01, 0, 1, 0.9, 0.9));
      arm.add(this._cyl(0.052, 0.045, 0.26, jacket, 0, -0.13, 0.01));
      arm.add(this._sphere(0.052, jacket, 0, -0.27, 0.01));
      arm.add(this._cyl(0.045, 0.038, 0.22, jacket, 0, -0.4, 0.035, 0.12));
      arm.add(this._sphere(0.06, dark, 0, -0.53, 0.08, 1, 1.05, 1));
      const cuff = this._cyl(0.05, 0.048, 0.04, white, 0, -0.46, 0.055);
      arm.add(cuff);
      return arm;
    };
    this.armL = buildArm(-1);
    this.armR = buildArm(1);
    this.upper.add(this.armL, this.armR);

    // Poles: shaft, grip and basket under each hand.
    const poleGeo = new THREE.CylinderGeometry(0.009, 0.009, 1.12, 6);
    poleGeo.translate(0, -0.56, 0);
    for (const arm of [this.armL, this.armR]) {
      const pole = new THREE.Group();
      pole.position.set(0, -0.5, 0.03);
      pole.rotation.x = -0.9;
      const shaft = new THREE.Mesh(poleGeo, poles);
      shaft.castShadow = true;
      pole.add(shaft);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 6), dark);
      grip.position.y = -0.02;
      pole.add(grip);
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.014, 8), poles);
      basket.position.y = -1.1;
      pole.add(basket);
      arm.add(pole);
    }

    // Skis.
    const skiMat = this._mat(0xf0b52c, 0.38, 0.1);
    this.skiMat = skiMat;
    this.skiL = this._ski(skiMat);
    this.skiL.position.set(-0.15, 0.065, 0.02);
    this.leanGroup.add(this.skiL);
    this.skiR = this._ski(skiMat);
    this.skiR.position.set(0.15, 0.065, 0.02);
    this.leanGroup.add(this.skiR);

    this.skiHome = [
      { pos: this.skiL.position.clone(), quat: this.skiL.quaternion.clone() },
      { pos: this.skiR.position.clone(), quat: this.skiR.quaternion.clone() },
    ];

    this.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(this.root);
  }

  // Wear the kit bought in the shop: jacket, goggle, helmet, boot and ski
  // colours.
  setLook(look) {
    if (!look) return;
    if (look.jacket != null && this.jacketMat) {
      this.jacketMat.color.set(look.jacket);
    }
    if (look.goggles != null && this.gogglesMat) {
      this.gogglesMat.color.set(0x1d1f24);
      this.gogglesMat.emissive.set(look.goggles);
      this.gogglesMat.emissiveIntensity = 0.5;
    }
    if (look.pants != null && this.pantsMat) {
      this.pantsMat.color.set(look.pants);
    }
    if (look.helmet != null && this.helmetMat) {
      this.helmetMat.color.set(look.helmet);
    }
    if (look.boots != null && this.bootsMat) {
      this.bootsMat.color.set(look.boots);
    }
    if (look.skis != null && this.skiMat) {
      this.skiMat.color.set(look.skis);
    }
  }

  // Apply the handling of the gear: grip, powder float and drag multiply.
  applyGear(mods) {
    const m = mods || {};
    this.gear = {
      grip: m.grip == null ? 1 : m.grip,
      powder: m.powder == null ? 1 : m.powder,
      drag: m.drag == null ? 1 : m.drag,
    };
  }

  /* ------------------------------------------------------------- reset */

  // Restart at the summit drop-in, or at a checkpoint when `spawn` (a point
  // with x, z and heading) is given.
  reset(snapCamera = false, spawn = null) {
    const run = this.terrain.runs[0];
    const s0 = run.samples[3] || run.samples[0];
    const s1 = run.samples[9] || run.samples[run.samples.length - 1];
    const x = spawn ? spawn.x : s0[0];
    const z = spawn ? spawn.z : s0[1];
    this.pos.set(x, this.terrain.heightAt(x, z) + 0.05, z);
    this.heading = spawn ? spawn.heading : Math.atan2(s1[0] - s0[0], s1[1] - s0[1]);
    this.vel.set(0, 0, 0);
    this.snowState = null;
    this.lean = 0;
    this.tuck = 0;
    this.brakeAmt = 0;
    this.grounded = true;
    this.airTime = 0;
    this.jumping = false;
    this.trickSpin = 0;
    this.trickFlip = 0;
    this.grab = 0;
    this.grabKind = null;
    this.walking = false;
    this.walkPhase = 0;
    this.crashed = false;
    this.crashTime = 0;
    this.crashReason = '';
    this.root.visible = this.cameraMode === 0;
    this.root.rotation.set(0, 0, 0);
    this.leanGroup.rotation.set(0, 0, 0);
    this.root.position.copy(this.pos);

    // put skis back on the feet
    const skis = [this.skiL, this.skiR];
    for (let i = 0; i < 2; i++) {
      const ski = skis[i];
      if (ski.parent !== this.leanGroup) this.leanGroup.add(ski);
      ski.position.copy(this.skiHome[i].pos);
      ski.quaternion.copy(this.skiHome[i].quat);
    }

    this._updateRig(0);

    const fwd = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.camPos.copy(this.pos).addScaledVector(fwd, -6).add(new THREE.Vector3(0, 2.4, 0));
    this.camLook.copy(this.pos).addScaledVector(fwd, 10);
    if (snapCamera) this.cameraSnap = true;
  }

  /* ------------------------------------------------------------ physics */

  get speedKmh() { return Math.hypot(this.vel.x, this.vel.z) * 3.6; }
  get altitude() { return Math.round(this.pos.y + 1070); }
  get speed3() { return this.vel.length(); }

  update(dt, input, camera) {
    this.time += dt;
    if (this.crashed) {
      this._updateCrash(dt, camera);
      this.spray.update(dt);
      return;
    }

    const t = this.terrain;
    const pos = this.pos;
    const n = t.normalAt(pos.x, pos.z, this._n);

    this.lean = damp(this.lean, clamp(input.lean, -1, 1), 9, dt);
    this.tuck = damp(this.tuck, input.tuck ? 1 : 0, 8, dt);
    this.brakeAmt = damp(this.brakeAmt, input.brake ? 1 : 0, 10, dt);

    const fwd = this._fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    const piste = t.pisteAt(pos.x, pos.z);
    const snowState = this.snow ? this.snow.sample(pos.x, pos.z) : null;
    this.snowState = snowState;
    let surf;
    if (snowState) {
      // Powder, groomers, ice and slush each bring their own edge grip,
      // friction and drag; the snow field decides which one is underfoot.
      surf = { friction: snowState.friction, grip: snowState.grip, drag: snowState.drag };
      this.surface = snowState.type;
    } else {
      surf = piste > 0.5 ? GROOMED : POWDER;
      this.surface = piste > 0.5 ? 'groomed' : 'powder';
    }

    let vLat = 0;

    // Can the mountain still take you down? On the flat village square, on
    // the lake, or on a slope you have turned back uphill, you get off the
    // skis and walk.
    const ahead = 2.2;
    const grade = -(t.heightAt(pos.x + fwd.x * ahead, pos.z + fwd.z * ahead)
      - t.heightAt(pos.x, pos.z)) / ahead;
    if (this.grounded) {
      if (!this.walking && grade < 0.06 && this.speed3 < 2.4) this.walking = true;
      else if (this.walking && grade > 0.11) this.walking = false;
    }

    if (this.walking && this.grounded) {
      // pushing along on the poles, skis shuffling on the snow
      const walk = input.tuck ? 1.75 : 0;
      const back = input.brake ? -1.1 : 0;
      this.vel.set(fwd.x * (walk + back), 0, fwd.z * (walk + back));
      this.heading -= this.lean * 1.6 * dt;
      this.walkPhase += (walk + back) * dt * 6.5;
      pos.addScaledVector(this.vel, dt);
      pos.x = clamp(pos.x, -HALF + 25, HALF - 25);
      pos.z = clamp(pos.z, -HALF + 25, HALF - 25);
      pos.y = t.heightAt(pos.x, pos.z);
      this.vLateral = 0;

      // the village is no crash course: you just stop against what you walk into
      const walked = this.world.collide(pos.x, pos.z, 0.5);
      if (walked) {
        const dx = pos.x - walked.x;
        const dz = pos.z - walked.z;
        const d = Math.hypot(dx, dz) || 0.001;
        const push = walked.r + 0.5 - d;
        if (push > 0) {
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        }
      }

      // a hop off the flat, so a trick still works from a standstill
      if (input.jump) {
        const nrm = t.normalAt(pos.x, pos.z, this._n);
        this.vel.addScaledVector(nrm, 3.0);
        this.grounded = false;
        this.airTime = 0;
        this.jumping = true;
        this.sprayBurst(8, 0.8);
      }

      this._updateRig(dt);
      this.updateCamera(dt, camera);
      this.spray.update(dt);
      return;
    }

    if (this.grounded) {
      this.vel.y -= 9.81 * dt;
      const vn = this.vel.dot(n);
      this.vel.addScaledVector(n, -vn);

      const f = this._f.copy(fwd).addScaledVector(n, -fwd.dot(n));
      if (f.lengthSq() < 1e-6) f.copy(fwd);
      f.normalize();
      const lat = this._lat.crossVectors(n, f).normalize();

      let vF = this.vel.dot(f);
      let vL = this.vel.dot(lat);

      const edge = Math.abs(this.lean);
      const gearGrip = this.gear.grip * (this.surface === 'powder' ? this.gear.powder : 1);
      const grip = surf.grip * gearGrip * (0.5 + 0.9 * edge) * (this.brakeAmt > 0.5 ? 0.45 : 1);
      vL *= Math.exp(-grip * dt);

      const mu = surf.friction + this.brakeAmt * 0.55;
      const dec = mu * 9.81 * dt;
      if (Math.abs(vF) <= dec) vF = 0;
      else vF -= Math.sign(vF) * dec;

      vF *= 1 - surf.drag * this.gear.drag * Math.abs(vF) * dt * (1 - 0.3 * this.tuck);
      if (this.tuck > 0.5 && Math.abs(vF) < 3.2) vF += 1.9 * dt * this.tuck;

      this.vel.copy(f).multiplyScalar(vF).addScaledVector(lat, vL);
      vLat = Math.abs(vL);
      this.vLateral = vLat;

      const sp = Math.abs(vF);
      if (sp > 0.55) {
        // The ski wants the arc radius its edge angle asks for, but the edge
        // can only hold so much sideways force: past that the ski slides
        // wide. More lean means a tighter arc and more grip.
        const R = 3.2 + 30 * (1 - edge);
        const gripAcc = 9.81 * (surf.grip * gearGrip / GROOMED.grip) * (0.8 + 1.6 * edge);
        let omega = Math.min(sp / R, 2.3, gripAcc / sp);
        if (this.brakeAmt > 0.5) omega *= 0.4;
        this.heading -= this.lean * omega * dt;
      }
    } else {
      this.airTime += dt;
      this.vel.y -= 9.81 * dt;
      this.heading -= this.lean * 0.85 * dt;
      const drag = 1 - 0.00055 * this.vel.length() * dt;
      this.vel.multiplyScalar(drag);
      this.vLateral = 0;
    }

    // ollie
    if (input.jump && this.grounded) {
      // A pop off the snow: the push goes along the surface normal, so it
      // lifts you clear of a roller without launching you off a steep pitch.
      const pop = 3.4 + Math.min(3.4, this.speed3 * 0.055);
      this.vel.addScaledVector(n, pop);
      this.grounded = false;
      this.airTime = 0;
      this.jumping = true;
      this.sprayBurst(10, 1.0);
    }

    // integrate
    pos.addScaledVector(this.vel, dt);
    pos.x = clamp(pos.x, -HALF + 25, HALF - 25);
    pos.z = clamp(pos.z, -HALF + 25, HALF - 25);

    const g = t.heightAt(pos.x, pos.z);

    if (this.grounded) {
      const rise = g - pos.y;
      if (rise > 2.4 && this.speed3 > 8) {
        this.crash('hit a wall of snow');
        return;
      }
      const dropLimit = Math.max(0.55, this.speed3 * dt * 1.7);
      if (g < pos.y - dropLimit) {
        this.grounded = false;
        this.airTime = 0;
      } else {
        // Stay on the snow: the velocity keeps its slope component, so the
        // next frame's gravity projection is not cancelled by flattening.
        pos.y = g;
      }
    } else if (pos.y <= g) {
      this._land(g, t);
      if (this.crashed) return;
    }

    // obstacles
    const hit = this.world.collide(pos.x, pos.z, 0.5);
    if (hit) {
      const dx = pos.x - hit.x;
      const dz = pos.z - hit.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const push = hit.r + 0.5 - d;
      if (push > 0) {
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      }
      if (this.speed3 > 5) {
        this.crash(hit.type === 'tree' ? 'hit a tree at speed' : 'hit a rock');
        return;
      }
      this.vel.multiplyScalar(0.15);
    }

    // spray
    if (this.grounded) {
      const sp = this.speedKmh / 3.6;
      // Deep powder throws a plume even in a straight line; ice barely
      // sprays at all.
      const deep = this.snowState ? clamp((this.snowState.depth - 0.3) / 0.8, 0, 1) : 0.6;
      const plume = this.surface === 'powder' ? Math.min(1, sp / 14) * (0.25 + deep * 0.45) : 0;
      const skid = this.surface === 'ice' ? 0.15 : 1;
      const intensity = Math.min(1, vLat / 6) * 0.7 * skid + plume;
      const count = Math.floor(intensity * 4 + Math.random());
      if (intensity > 0.12) {
        for (let i = 0; i < count; i++) this._emitSpray(vLat);
      }
    }

    this._updateRig(dt);
    this.updateCamera(dt, camera);
    this.spray.update(dt);
  }

  _land(g, t) {
    // A pop of your own skis lands with the skis pointing where you aimed
    // them in the air, so it only falls off a real cliff; air the mountain
    // throws you off still has to be landed straight.
    const fromJump = this.jumping;
    this.jumping = false;
    // How hard you meet the snow, measured into the slope rather than
    // straight down: landing along the fall line is not an impact.
    const n = t.normalAt(this.pos.x, this.pos.z, this._n);
    const impact = -this.vel.dot(n);
    const vh = Math.hypot(this.vel.x, this.vel.z);
    const velDir = Math.atan2(this.vel.x, this.vel.z);
    let dAng = velDir - this.heading;
    dAng = Math.atan2(Math.sin(dAng), Math.cos(dAng));
    const mismatch = Math.abs(dAng);

    if (fromJump) {
      if (impact > 30) {
        this.crash('landed badly');
        return;
      }
    } else if (impact > 16 || (vh > 12 && mismatch > 1.3) || (vh > 19 && mismatch > 0.95)) {
      this.crash('landed badly');
      return;
    }
    this.pos.y = g;
    if (fromJump) {
      // rebuild the carve you took off from: the velocity comes round to
      // the heading instead of skidding out sideways
      const f = this._fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
      this.vel.x = f.x * vh;
      this.vel.z = f.z * vh;
    }
    this.vel.addScaledVector(n, -this.vel.dot(n));
    this.grounded = true;
    this.airTime = 0;
    this.vel.multiplyScalar(fromJump ? 0.985 : 0.95);
    this.sprayBurst(8, 0.9);
  }

  _emitSpray(vLat) {
    const fwd = this._fwd;
    const side = this._lat;
    const x = this.pos.x - fwd.x * (0.5 + Math.random() * 0.4) + side.x * (Math.random() - 0.5) * 0.5;
    const z = this.pos.z - fwd.z * (0.5 + Math.random() * 0.4) + side.z * (Math.random() - 0.5) * 0.5;
    const y = this.pos.y + 0.08;
    const back = -2 - Math.random() * 3;
    const lateral = (Math.random() - 0.5) * (2 + vLat * 0.8);
    this.spray.emit(
      x, y, z,
      fwd.x * back + side.x * lateral + this.vel.x * 0.15,
      1.2 + Math.random() * 2.4,
      fwd.z * back + side.z * lateral + this.vel.z * 0.15,
      1.6 + Math.random() * 2.2
    );
  }

  sprayBurst(count, power) {
    const fwd = this._fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.5;
      this.spray.emit(
        this.pos.x + Math.cos(a) * r,
        this.pos.y + 0.1,
        this.pos.z + Math.sin(a) * r,
        Math.cos(a) * (1 + Math.random() * 3) * power + this.vel.x * 0.2,
        1.8 + Math.random() * 4 * power,
        Math.sin(a) * (1 + Math.random() * 3) * power + this.vel.z * 0.2,
        2 + Math.random() * 3
      );
    }
  }

  /* -------------------------------------------------------------- crash */

  crash(reason) {
    if (this.crashed) return;
    this.crashed = true;
    this.jumping = false;
    this.crashTime = 0;
    this.crashReason = reason;
    this.crashVel = this.vel.clone();
    this.crashVel.y = Math.max(this.crashVel.y, 3);
    this.spin = new THREE.Vector3(
      (Math.random() - 0.5) * 9,
      (Math.random() - 0.5) * 7,
      (Math.random() - 0.5) * 9
    );
    this.tumble = new THREE.Euler(-0.3, this.heading, 0.25, 'YXZ');

    this.skiVel = [];
    this.skiSpin = [];
    const skis = [this.skiL, this.skiR];
    for (let i = 0; i < 2; i++) {
      const ski = skis[i];
      this.scene.attach(ski);
      this.skiVel.push(this.vel.clone().multiplyScalar(0.55).add(new THREE.Vector3(
        (Math.random() - 0.5) * 5,
        2.5 + Math.random() * 3.5,
        (Math.random() - 0.5) * 5
      )));
      this.skiSpin.push(new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12
      ));
    }
    this.sprayBurst(30, 1.6);
  }

  _updateCrash(dt, camera) {
    this.crashTime += dt;
    const t = this.terrain;

    this.crashVel.y -= 9.81 * dt;
    this.pos.addScaledVector(this.crashVel, dt);
    const g = t.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < g) {
      this.pos.y = g;
      this.crashVel.y *= -0.22;
      this.crashVel.x *= 0.78;
      this.crashVel.z *= 0.78;
      if (Math.abs(this.crashVel.y) < 1) this.crashVel.y = 0;
    }
    if (this.pos.y <= g + 0.03) {
      this.crashVel.x *= 1 - Math.min(0.9, 2.4 * dt);
      this.crashVel.z *= 1 - Math.min(0.9, 2.4 * dt);
      this.spin.multiplyScalar(1 - Math.min(0.9, 1.5 * dt));
    }

    this.tumble.x += this.spin.x * dt;
    this.tumble.y += this.spin.y * dt;
    this.tumble.z += this.spin.z * dt;
    this.root.position.copy(this.pos);
    this.root.quaternion.setFromEuler(this.tumble);

    const skis = [this.skiL, this.skiR];
    for (let i = 0; i < 2; i++) {
      const ski = skis[i];
      const v = this.skiVel[i];
      v.y -= 9.81 * dt;
      ski.position.addScaledVector(v, dt);
      const sg = t.heightAt(ski.position.x, ski.position.z) + 0.03;
      if (ski.position.y < sg) {
        ski.position.y = sg;
        v.y *= -0.3;
        v.x *= 0.82;
        v.z *= 0.82;
        this.skiSpin[i].multiplyScalar(0.9);
      }
      ski.rotateX(this.skiSpin[i].x * dt);
      ski.rotateY(this.skiSpin[i].y * dt);
      ski.rotateZ(this.skiSpin[i].z * dt);
    }

    // camera
    const fwd = this._fwd.set(Math.sin(this.tumble.y), 0, Math.cos(this.tumble.y));
    const desired = this._desired.copy(this.pos).addScaledVector(fwd, -8);
    desired.y = this.pos.y + 4.5;
    const gy = t.heightAt(desired.x, desired.z) + 1.4;
    if (desired.y < gy) desired.y = gy;
    this.camPos.lerp(desired, 1 - Math.exp(-3 * dt));
    camera.position.copy(this.camPos);
    this.camLook.lerp(this.pos, 1 - Math.exp(-8 * dt));
    camera.lookAt(this.camLook);
    camera.fov = damp(camera.fov, 58, 2, dt);
    camera.updateProjectionMatrix();
  }

  /* ---------------------------------------------------------------- rig */

  _updateRig(dt) {
    const t = this.terrain;
    const n = t.normalAt(this.pos.x, this.pos.z, this._n);
    const fwd = this._fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    const f = this._f.copy(fwd).addScaledVector(n, -fwd.dot(n));
    if (f.lengthSq() < 1e-6) f.copy(fwd);
    f.normalize();
    const right = this._right.crossVectors(n, f).normalize();
    this._m.makeBasis(right, n, f);
    this.root.quaternion.setFromRotationMatrix(this._m);
    this.root.position.copy(this.pos);
    this.root.position.y += 0.01;

    // Tricks turn the whole skier about the snow: a spin comes round the
    // surface normal, a flip goes head over heels about the ski edge. On
    // landing only the leftover turn is left, and it settles quickly.
    if (this.trickSpin) {
      this._q.setFromAxisAngle(n, this.trickSpin);
      this.root.quaternion.premultiply(this._q);
    }
    if (this.trickFlip) {
      this._q.setFromAxisAngle(right, this.trickFlip);
      this.root.quaternion.premultiply(this._q);
      // the somersault turns about the waist, so the feet swing under you
      const waist = this._v0.copy(this.root.position).addScaledVector(n, 0.95);
      const feet = this._v1.copy(this.root.position).sub(waist)
        .applyQuaternion(this._q).add(waist);
      this.root.position.copy(feet);
    }

    this.leanGroup.rotation.z = this.lean * 0.5;

    const sp = this.speedKmh / 3.6;
    const crouch = clamp(this.tuck * 0.65 + Math.min(1, sp / 26) * 0.4, 0, 1);
    this.upper.position.y = 0.94 - crouch * 0.2;
    this.upper.rotation.x = 0.06 + crouch * 0.3;
    this.legL.rotation.x = -0.08 - crouch * 0.5;
    this.legR.rotation.x = -0.08 - crouch * 0.5;
    this.armL.rotation.x = -0.1 - this.tuck * 0.55;
    this.armR.rotation.x = -0.1 - this.tuck * 0.55;
    this.armL.rotation.z = 0.16 + Math.abs(this.lean) * 0.1;
    this.armR.rotation.z = -0.16 - Math.abs(this.lean) * 0.1;

    // Braking makes a snowplough: the ski tips turn in toward each other in
    // front and the tails swing out behind.
    const skew = this.brakeAmt * 0.5;
    this.skiL.rotation.y = skew;
    this.skiR.rotation.y = -skew;
    this.skiL.rotation.z = 0.02 + this.lean * 0.18;
    this.skiR.rotation.z = 0.02 + this.lean * 0.18;

    if (this.grab > 0.01) {
      const g = this.grab;
      this.legL.rotation.x = -0.08 - g * 0.95;
      this.legR.rotation.x = -0.08 - g * 0.95;
      this.upper.rotation.x = 0.06 + g * 0.42;
      if (this.grabKind === 'mute') {
        // across the body to the outside edge
        this.armL.rotation.x = -0.1 - g * 1.0;
        this.armR.rotation.x = -0.1 - g * 1.3;
        this.armL.rotation.z = 0.16 + g * 0.62;
        this.armR.rotation.z = -0.16 - g * 0.12;
      } else if (this.grabKind === 'tail') {
        // reaching back for the tail of the ski
        this.upper.rotation.x = 0.06 + g * 0.58;
        this.armL.rotation.x = -0.1 + g * 0.95;
        this.armR.rotation.x = -0.1 + g * 0.95;
        this.armL.rotation.z = 0.16 + g * 0.22;
        this.armR.rotation.z = -0.16 - g * 0.22;
      } else {
        // indy: both hands to the inside edge
        this.armL.rotation.x = -0.1 - g * 1.25;
        this.armR.rotation.x = -0.1 - g * 1.25;
        this.armL.rotation.z = 0.16 + g * 0.32;
        this.armR.rotation.z = -0.16 - g * 0.32;
      }
    }

    if (this.walking && this.grounded) {
      // a walking stride: legs alternate, the poles swing, the skis shuffle
      // forward and lift off the snow a little in turn
      const gait = Math.sin(this.walkPhase);
      const lift = Math.max(0, Math.cos(this.walkPhase));
      this.leanGroup.rotation.z = this.lean * 0.25;
      this.upper.rotation.x = 0.16 + lift * 0.07;
      this.legL.rotation.x = -0.12 - gait * 0.5;
      this.legR.rotation.x = -0.12 + gait * 0.5;
      this.armL.rotation.x = -0.1 + gait * 0.62;
      this.armR.rotation.x = -0.1 - gait * 0.62;
      this.armL.rotation.z = 0.24;
      this.armR.rotation.z = -0.24;
      this.skiL.rotation.y = 0;
      this.skiR.rotation.y = 0;
      this.skiL.rotation.z = 0.02;
      this.skiR.rotation.z = 0.02;
      this.skiL.position.set(-0.15, 0.03 + Math.max(0, gait) * 0.07, 0.02 + gait * 0.14);
      this.skiR.position.set(0.15, 0.03 + Math.max(0, -gait) * 0.07, 0.02 - gait * 0.14);
      this.root.position.y += Math.abs(gait) * 0.012;
    } else {
      this.skiL.position.set(-0.15, 0.065, 0.02);
      this.skiR.position.set(0.15, 0.065, 0.02);
    }

    // The boots are part of the legs, so the skis have to follow the hip
    // pivot too: otherwise a grab or a deep crouch swings the legs forward
    // while the skis stay under the old feet, and the legs look detached.
    const ankle = this._v0.set(0, -0.795, 0.02);
    const leftFoot = ankle.clone().applyAxisAngle(X_AXIS, this.legL.rotation.x);
    this.skiL.position.set(-0.15, 0.86 + leftFoot.y, leftFoot.z);
    this.skiL.rotation.x = this.legL.rotation.x;
    const rightFoot = ankle.set(0, -0.795, 0.02).applyAxisAngle(X_AXIS, this.legR.rotation.x);
    this.skiR.position.set(0.15, 0.86 + rightFoot.y, rightFoot.z);
    this.skiR.rotation.x = this.legR.rotation.x;

    // subtle body bob
    this.root.position.y += Math.sin(this.time * 9) * 0.008 * clamp(sp / 8, 0, 1);
  }

  /* ------------------------------------------------------------- camera */

  updateCamera(dt, camera) {
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const fwd = this._fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));

    if (this.cameraMode === 1) {
      this.root.visible = false;
      const headY = this.pos.y + 1.58 - clamp(this.tuck, 0, 1) * 0.18;
      camera.position.set(this.pos.x, headY, this.pos.z);
      const look = this._look.copy(this.pos).addScaledVector(fwd, 40);
      look.y = headY - 0.6 + clamp(this.vel.y, -8, 8) * 0.15;
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      camera.rotateZ(this.lean * 0.4);
      camera.fov = damp(camera.fov, 76 + Math.min(18, sp * 0.5), 4, dt);
      camera.updateProjectionMatrix();
      return;
    }

    this.root.visible = true;
    const dist = 5.6 + Math.min(4.5, sp * 0.11);
    const height = 2.15 + Math.min(1.3, sp * 0.045);
    const desired = this._desired.copy(this.pos).addScaledVector(fwd, -dist);
    desired.y += height;
    const gy = this.terrain.heightAt(desired.x, desired.z) + 1.15;
    if (desired.y < gy) desired.y = gy;

    if (this.cameraSnap) {
      this.camPos.copy(desired);
      this.cameraSnap = false;
    } else {
      this.camPos.lerp(desired, 1 - Math.exp(-7 * dt));
    }
    camera.position.copy(this.camPos);

    const target = this._look.copy(this.pos).addScaledVector(fwd, 9 + sp * 0.24);
    target.y += 1.45;
    this.camLook.lerp(target, 1 - Math.exp(-10 * dt));
    camera.up.set(0, 1, 0);
    camera.lookAt(this.camLook);
    camera.rotateZ(this.lean * 0.12);

    // speed shake
    const shake = Math.min(0.05, sp * 0.0014 + this.vLateral * 0.0025);
    if (shake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      camera.position.z += (Math.random() - 0.5) * shake;
    }

    camera.fov = damp(camera.fov, 62 + Math.min(24, sp * 0.78), 4, dt);
    camera.updateProjectionMatrix();
  }
}
