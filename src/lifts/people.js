// Ski World — the people: queuing riders, seated cabin riders, walkers.
//
// Each figure is one merged, vertex-coloured mesh built once per
// palette/pose and then shared: a queue of thirty riders costs thirty draw
// calls and no per-limb animation, which is the right trade at this scale.
// Figures bob and shuffle forward by moving the whole mesh.

import * as THREE from '../../vendor/three.module.js';

export const PALETTES = [
  { jacket: 0xd8402f, pants: 0x243140, helmet: 0xf3f6fa, skin: 0xd9a382 },
  { jacket: 0x2f6fd0, pants: 0x1d2530, helmet: 0x181b21, skin: 0xb98462 },
  { jacket: 0xe0a12b, pants: 0x2c3340, helmet: 0x2f8f6b, skin: 0xe0b18c },
  { jacket: 0x2f8f6b, pants: 0x3a2f28, helmet: 0xe7ecf2, skin: 0xc08a63 },
  { jacket: 0x8e44ad, pants: 0x22262d, helmet: 0x8e44ad, skin: 0x8d5a3b },
  { jacket: 0xe86a44, pants: 0x243140, helmet: 0x1f2933, skin: 0xd9a382 },
  { jacket: 0x3aa0b8, pants: 0x151a22, helmet: 0xf3f6fa, skin: 0xa8714d },
  { jacket: 0xc94f8a, pants: 0x2c3340, helmet: 0x181b21, skin: 0xe0b18c },
  { jacket: 0xf2c14e, pants: 0x243140, helmet: 0x1f2933, skin: 0x7d4f34 },
  { jacket: 0x7a5cff, pants: 0x1d2530, helmet: 0xe7ecf2, skin: 0xc08a63 },
];

export const PLAYER_PALETTE = { jacket: 0xd9472f, pants: 0x243140, helmet: 0xf3f6fa, skin: 0xd9a382 };

const partCache = new Map();
const meshMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.72,
  metalness: 0.03,
});

const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpVec = new THREE.Vector3();
const euler = new THREE.Euler();

function box(w, h, d) {
  return new THREE.BoxGeometry(w, h, d);
}

function addPart(list, geometry, color, pos, rot, scale) {
  const g = geometry.clone();
  if (scale) g.scale(scale[0], scale[1], scale[2]);
  if (rot) {
    euler.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
    tmpQuat.setFromEuler(euler);
  } else {
    tmpQuat.identity();
  }
  tmpMatrix.compose(
    tmpVec.set(pos[0], pos[1], pos[2]),
    tmpQuat,
    new THREE.Vector3(1, 1, 1)
  );
  g.applyMatrix4(tmpMatrix);
  const nonIndexed = g.index ? g.toNonIndexed() : g;
  const count = nonIndexed.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  list.push(nonIndexed);
  if (g !== nonIndexed) g.dispose();
}

function merge(list) {
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  let offset = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, offset * 3);
    norm.set(g.attributes.normal.array, offset * 3);
    col.set(g.attributes.color.array, offset * 3);
    offset += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

function makeSkiGeometry() {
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
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.rotateY(Math.PI);
  geo.translate(0, 0.022, 0);
  return geo;
}

const sharedGeo = {
  torso: new THREE.CylinderGeometry(0.2, 0.155, 0.54, 10),
  chest: new THREE.SphereGeometry(0.19, 12, 8),
  hips: new THREE.SphereGeometry(0.155, 10, 8),
  neck: new THREE.CylinderGeometry(0.06, 0.072, 0.08, 8),
  head: new THREE.SphereGeometry(0.125, 12, 10),
  jaw: new THREE.SphereGeometry(0.11, 10, 8),
  nose: new THREE.SphereGeometry(0.024, 6, 5),
  helmet: new THREE.SphereGeometry(0.158, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
  helmetRim: new THREE.TorusGeometry(0.14, 0.011, 6, 18),
  goggle: box(0.21, 0.055, 0.055),
  strap: box(0.25, 0.03, 0.028),
  ear: new THREE.SphereGeometry(0.035, 8, 6),
  shoulder: new THREE.SphereGeometry(0.06, 8, 6),
  upperArm: new THREE.CylinderGeometry(0.055, 0.046, 0.24, 7),
  forearm: new THREE.CylinderGeometry(0.045, 0.038, 0.22, 7),
  glove: new THREE.SphereGeometry(0.06, 8, 6),
  thigh: new THREE.CylinderGeometry(0.086, 0.07, 0.34, 8),
  shin: new THREE.CylinderGeometry(0.066, 0.052, 0.32, 8),
  knee: new THREE.SphereGeometry(0.072, 8, 6),
  boot: box(0.15, 0.18, 0.3),
  bootToe: box(0.15, 0.1, 0.1),
  bootHeel: box(0.15, 0.14, 0.08),
  ski: makeSkiGeometry(),
  pole: new THREE.CylinderGeometry(0.008, 0.008, 0.95, 4),
  poleGrip: new THREE.CylinderGeometry(0.018, 0.018, 0.12, 6),
  poleBasket: new THREE.CylinderGeometry(0.045, 0.045, 0.018, 8),
};

function addLeg(parts, palette, side, lean) {
  const x = side * 0.12;
  addPart(parts, sharedGeo.thigh, palette.pants, [x, 0.8, 0], [0.02 + lean, 0, 0]);
  addPart(parts, sharedGeo.knee, palette.pants, [x, 0.63, 0.02]);
  addPart(parts, sharedGeo.shin, palette.pants, [x, 0.45, 0.03], [-0.06 - lean * 0.5, 0, 0]);
  addPart(parts, sharedGeo.boot, 0x181b21, [x, 0.15, 0.05]);
  addPart(parts, sharedGeo.bootToe, 0x1e232a, [x, 0.1, 0.18]);
  addPart(parts, sharedGeo.bootHeel, 0x12161b, [x, 0.12, -0.075]);
}

function addArm(parts, palette, side, angle) {
  const x = side * 0.285;
  addPart(parts, sharedGeo.shoulder, palette.jacket, [x, 1.53, 0], null, [1, 0.9, 0.9]);
  addPart(parts, sharedGeo.upperArm, palette.jacket, [x + side * 0.012, 1.4, 0.01], [angle, 0, side * 0.1]);
  addPart(parts, sharedGeo.forearm, palette.jacket, [x + side * 0.03, 1.17, 0.07], [0.18, 0, side * 0.06]);
  addPart(parts, sharedGeo.glove, 0x20242b, [x + side * 0.04, 1.05, 0.09]);
}

function addHead(parts, palette) {
  addPart(parts, sharedGeo.neck, palette.skin, [0, 1.66, 0]);
  addPart(parts, sharedGeo.head, palette.skin, [0, 1.78, 0.005], null, [1, 1.03, 0.96]);
  addPart(parts, sharedGeo.jaw, palette.skin, [0, 1.73, 0.035], null, [0.8, 0.66, 0.78]);
  addPart(parts, sharedGeo.nose, palette.skin, [0, 1.77, 0.125]);
  addPart(parts, sharedGeo.helmet, palette.helmet, [0, 1.86, 0], null, [1.03, 0.95, 1.06]);
  addPart(parts, sharedGeo.helmetRim, 0x1b2027, [0, 1.78, 0], [Math.PI / 2, 0, 0]);
  addPart(parts, sharedGeo.goggle, 0x1d2026, [0, 1.795, 0.122]);
  addPart(parts, sharedGeo.strap, 0x161a20, [0, 1.805, 0.035]);
  for (const side of [-1, 1]) {
    addPart(parts, sharedGeo.ear, 0x20252c, [side * 0.135, 1.78, 0.0], null, [0.6, 1, 0.8]);
  }
}

function addSkis(parts, skiColor) {
  const color = skiColor ?? 0xf0b52c;
  addPart(parts, sharedGeo.ski, color, [-0.145, 0.025, 0.02], [0, 0.02, -0.04]);
  addPart(parts, sharedGeo.ski, color, [0.145, 0.025, 0.02], [0, -0.02, -0.04]);
}

function addPoles(parts, tuck) {
  const angle = tuck ? 0.55 : 0.18;
  for (const side of [-1, 1]) {
    addPart(parts, sharedGeo.pole, 0x9aa3ab, [side * 0.4, 0.65, -0.06], [angle, 0, side * 0.14]);
    addPart(parts, sharedGeo.poleGrip, 0x262b32, [side * 0.4, 1.1, -0.18], [angle, 0, side * 0.14]);
    addPart(parts, sharedGeo.poleBasket, 0x5d666f, [side * 0.4, 0.2, 0.22], [angle, 0, side * 0.14]);
  }
}

function buildPersonGeometry(palette, seated, withSkis, skiColor, skiing) {
  const parts = [];

  if (!seated) {
    const crouch = skiing ? 0.06 : 0;
    const torsoLean = skiing ? -0.09 : 0;

    addPart(parts, sharedGeo.hips, palette.pants, [0, 0.98, 0], null, [0.92, 0.62, 0.78]);
    addPart(parts, sharedGeo.torso, palette.jacket, [0, 1.34, -crouch * 0.1], [torsoLean, 0, 0], [1, 1, 0.7]);
    addPart(parts, sharedGeo.chest, palette.jacket, [0, 1.58, 0.01], [torsoLean, 0, 0], [1.04, 0.72, 0.76]);

    addLeg(parts, palette, -1, skiing ? 0.08 : 0);
    addLeg(parts, palette, 1, skiing ? 0.08 : 0);
    addArm(parts, palette, -1, skiing ? 0.22 : 0.08);
    addArm(parts, palette, 1, skiing ? 0.22 : 0.08);
    addHead(parts, palette);

    if (skiing) {
      addSkis(parts, skiColor);
      addPoles(parts, true);
    } else if (withSkis) {
      addPart(parts, sharedGeo.ski, skiColor ?? 0xf0b52c, [-0.42, 1.48, 0], [0.1, 0, 0.32]);
      addPart(parts, sharedGeo.ski, skiColor ?? 0xf0b52c, [-0.34, 1.5, 0.02], [0.1, 0, 0.3]);
      addPart(parts, sharedGeo.pole, 0x9aa3ab, [0.44, 1.22, 0.02], [0, 0, -0.12]);
    }
  } else {
    // Seated on a bench: hips at seat height, thighs forward, shins down.
    const torsoLean = 0.12;
    addPart(parts, sharedGeo.hips, palette.pants, [0, 0.57, 0], null, [0.92, 0.62, 0.78]);
    addPart(parts, sharedGeo.torso, palette.jacket, [0, 0.98, 0.02], [torsoLean, 0, 0], [1, 1, 0.72]);
    addPart(parts, sharedGeo.chest, palette.jacket, [0, 1.22, 0.08], [torsoLean, 0, 0], [1.04, 0.72, 0.76]);

    for (const side of [-1, 1]) {
      addPart(parts, sharedGeo.thigh, palette.pants, [side * 0.12, 0.48, 0.3], [-1.35, 0, 0]);
      addPart(parts, sharedGeo.knee, palette.pants, [side * 0.12, 0.46, 0.59]);
      addPart(parts, sharedGeo.shin, palette.pants, [side * 0.12, 0.24, 0.62], [0.05, 0, 0]);
      addPart(parts, sharedGeo.boot, 0x181b21, [side * 0.12, 0.1, 0.66]);
      addPart(parts, sharedGeo.bootToe, 0x1e232a, [side * 0.12, 0.08, 0.79]);
    }

    for (const side of [-1, 1]) {
      addPart(parts, sharedGeo.shoulder, palette.jacket, [side * 0.285, 1.18, 0.04], null, [1, 0.9, 0.9]);
      addPart(parts, sharedGeo.upperArm, palette.jacket, [side * 0.29, 1.05, 0.1], [-0.5, 0, side * 0.06]);
      addPart(parts, sharedGeo.forearm, palette.jacket, [side * 0.31, 0.84, 0.22], [-1.1, 0, side * 0.04]);
      addPart(parts, sharedGeo.glove, 0x20242b, [side * 0.32, 0.68, 0.28]);
    }

    addPart(parts, sharedGeo.neck, palette.skin, [0, 1.29, 0.02]);
    addPart(parts, sharedGeo.head, palette.skin, [0, 1.4, 0.025], null, [1, 1.03, 0.96]);
    addPart(parts, sharedGeo.jaw, palette.skin, [0, 1.35, 0.06], null, [0.8, 0.66, 0.78]);
    addPart(parts, sharedGeo.nose, palette.skin, [0, 1.39, 0.145]);
    addPart(parts, sharedGeo.helmet, palette.helmet, [0, 1.48, 0.02], null, [1.03, 0.95, 1.06]);
    addPart(parts, sharedGeo.helmetRim, 0x1b2027, [0, 1.4, 0.02], [Math.PI / 2, 0, 0]);
    addPart(parts, sharedGeo.goggle, 0x1d2026, [0, 1.415, 0.138]);
    addPart(parts, sharedGeo.strap, 0x161a20, [0, 1.425, 0.055]);
    for (const side of [-1, 1]) {
      addPart(parts, sharedGeo.ear, 0x20252c, [side * 0.135, 1.4, 0.02], null, [0.6, 1, 0.8]);
    }
  }

  return merge(parts);
}

function personGeometry(palette, seated, withSkis, skiColor, skiing) {
  const key = `${palette.jacket}-${palette.pants}-${palette.helmet}-${palette.skin}-${seated}-${withSkis}-${skiing}-${skiColor}`;
  let g = partCache.get(key);
  if (!g) {
    g = buildPersonGeometry(palette, seated, withSkis, skiColor, skiing);
    partCache.set(key, g);
  }
  return g;
}

export function makePerson({ palette, seated = false, skis = false, skiColor, skiing = false } = {}) {
  const pal = palette || PALETTES[Math.floor(Math.random() * PALETTES.length)];
  const mesh = new THREE.Mesh(personGeometry(pal, seated, skis, skiColor, skiing), meshMaterial);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return mesh;
}

export function randomPalette() {
  return PALETTES[Math.floor(Math.random() * PALETTES.length)];
}
