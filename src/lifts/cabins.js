// Ski World — cabin geometry: the enclosed eight- to ten-seat gondola cabin
// and the thirty-rider tram cabin, both with sliding doors, tinted glass,
// benches and an interior you can sit inside.

import * as THREE from '../../vendor/three.module.js';
import { makePerson, PLAYER_PALETTE } from './people.js';

const glassMaterial = new THREE.MeshStandardMaterial({
  color: 0xb9d9ea,
  transparent: true,
  opacity: 0.34,
  roughness: 0.06,
  metalness: 0.35,
  depthWrite: false,
  side: THREE.DoubleSide,
});

const shellMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.42,
  metalness: 0.18,
});

const interiorMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.66,
  emissive: 0x141820,
  emissiveIntensity: 0.55,
});

const doorMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.38,
  metalness: 0.22,
});

const skiRackMaterial = new THREE.MeshStandardMaterial({ color: 0x252a31, roughness: 0.5 });

const tmpMat = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpE = new THREE.Euler();

function coloredBox(list, w, h, d, color, pos, rot) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.scale(1, 1, 1);
  if (rot) {
    tmpE.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
    tmpQ.setFromEuler(tmpE);
  } else {
    tmpQ.identity();
  }
  tmpMat.compose(tmpV.set(pos[0], pos[1], pos[2]), tmpQ, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(tmpMat);
  const ng = g.toNonIndexed();
  g.dispose();
  const count = ng.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  ng.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  list.push(ng);
}

function mergeGeo(list) {
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  let o = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) norm.set(g.attributes.normal.array, o * 3);
    // Glass panels are merged without vertex colours: they are drawn by
    // their own material, so fill white and let the material show through.
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3);
    else col.fill(1, o * 3, (o + n) * 3);
    o += n;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

function glassBox(list, w, h, d, pos) {
  const g = new THREE.BoxGeometry(w, h, d);
  tmpMat.compose(tmpV.set(pos[0], pos[1], pos[2]), tmpQ.identity(), new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(tmpMat);
  list.push(g);
}

const specCache = new Map();

export function cabinSpec(line) {
  const key = `${line.type}-${line.seats}-${line.color}`;
  if (specCache.has(key)) return specCache.get(key);
  const spec = line.type === 'chair'
    ? buildChairSpec(line)
    : line.type === 'tram'
      ? buildTramSpec(line)
      : buildGondolaSpec(line);
  specCache.set(key, spec);
  return spec;
}

function buildGondolaSpec(line) {
  const w = 2.3;
  const d = 2.1;
  const h = 2.16;
  const color = line.color;
  const white = 0xf2f5f7;
  const dark = 0x181c22;
  const shell = [];
  const glass = [];

  // floor and skirt
  coloredBox(shell, w, 0.12, d, 0x2b3038, [0, 0.03, 0]);
  coloredBox(shell, w + 0.06, 0.26, d + 0.06, dark, [0, 0.18, 0]);
  // lower body panels
  coloredBox(shell, 0.09, 0.84, d, color, [-w / 2, 0.72, 0]);
  coloredBox(shell, 0.09, 0.84, d, color, [w / 2, 0.72, 0]);
  coloredBox(shell, w, 0.84, 0.09, color, [0, 0.72, -d / 2]);
  coloredBox(shell, w, 0.84, 0.09, color, [0, 0.72, d / 2]);
  // corner pillars and roof rail
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      coloredBox(shell, 0.1, h - 0.9, 0.1, white, [sx * (w / 2 - 0.02), 1.53, sz * (d / 2 - 0.02)]);
    }
  }
  // side door frames and rear/front window sills
  coloredBox(shell, 0.1, 0.28, 0.1, white, [-w / 2, 1.02, 0]);
  coloredBox(shell, 0.1, 0.28, 0.1, white, [w / 2, 1.02, 0]);
  coloredBox(shell, w + 0.04, 0.2, 0.1, white, [0, 2.02, -d / 2]);
  coloredBox(shell, w + 0.04, 0.2, 0.1, white, [0, 2.02, d / 2]);
  // roof
  coloredBox(shell, w + 0.16, 0.1, d + 0.16, white, [0, h - 0.03, 0]);
  coloredBox(shell, w - 0.2, 0.16, d - 0.24, 0xe4e9ee, [0, h + 0.08, 0]);
  coloredBox(shell, w + 0.2, 0.06, 0.3, color, [0, h - 0.09, d / 2 + 0.02]);
  // hanger arm + grip
  coloredBox(shell, 0.2, 1.95, 0.2, 0x3a424c, [0, h + 1.02, 0]);
  coloredBox(shell, 0.6, 0.18, 0.5, 0x22272e, [0, h + 2.0, 0]);
  coloredBox(shell, 1.15, 0.12, 0.22, 0x4a525c, [0, h + 1.52, 0]);
  // front bumper and line stripe
  coloredBox(shell, w + 0.04, 0.12, 0.06, white, [0, 0.42, d / 2 + 0.03]);
  coloredBox(shell, w + 0.04, 0.12, 0.06, white, [0, 0.42, -d / 2 - 0.03]);

  // glass: side panes either side of the doors + upper pane above the door
  for (const sx of [-1, 1]) {
    glassBox(glass, 0.03, 1.0, 0.52, [sx * (w / 2), 1.56, -0.74]);
    glassBox(glass, 0.03, 1.0, 0.52, [sx * (w / 2), 1.56, 0.74]);
    glassBox(glass, 0.03, 0.2, 0.86, [sx * (w / 2), 1.96, 0]);
  }
  glassBox(glass, w - 0.28, 0.98, 0.03, [0, 1.56, -d / 2]);
  glassBox(glass, w - 0.28, 0.98, 0.03, [0, 1.56, d / 2]);

  // interior: floor mat, benches facing each other, backrests, handrail
  const interior = [];
  coloredBox(interior, w - 0.24, 0.05, d - 0.24, 0x3a4048, [0, 0.1, 0]);
  const seatX = [];
  const n = line.seats / 2;
  const span = n === 4 ? 1.62 : 1.98;
  for (let i = 0; i < n; i++) {
    seatX.push(n === 1 ? 0 : -span / 2 + (i / (n - 1)) * span);
  }
  for (const sz of [-1, 1]) {
    coloredBox(interior, w - 0.3, 0.14, 0.56, 0x2c3a4d, [0, 0.46, sz * 0.62]);
    coloredBox(interior, w - 0.3, 0.5, 0.1, 0x2c3a4d, [0, 0.7, sz * 0.9]);
  }
  coloredBox(interior, 0.05, 0.05, d - 0.5, 0xb7c0c9, [0, 1.86, 0]);

  const seats = [];
  for (const sx of seatX) {
    seats.push({ x: sx, y: 0.08, z: -0.62, rotY: 0 });
    seats.push({ x: sx, y: 0.08, z: 0.62, rotY: Math.PI });
  }

  return {
    type: 'gondola',
    width: w,
    depth: d,
    height: h,
    hanger: h + 2.0,
    floorHeight: 0.55,
    shellGeo: mergeGeo(shell),
    glassGeo: mergeGeo(glass.map((g) => g.toNonIndexed())),
    interiorGeo: mergeGeo(interior),
    doors: [
      buildDoor(-w / 2, 1.03, 0, 'side', color),
      buildDoor(w / 2, 1.03, 0, 'side', color),
    ],
    seats,
    playerSeat: capacityIndex(line.seats),
    capacity: line.seats,
    windows: [
      { pos: [-w / 2 + 0.09, 1.45, 0], dir: [-1, 0, 0] },
      { pos: [w / 2 - 0.09, 1.45, 0], dir: [1, 0, 0] },
    ],
  };
}

function capacityIndex(capacity) {
  return capacity - 1;
}

function buildTramSpec(line) {
  const w = 4.9;
  const d = 3.5;
  const h = 2.62;
  const color = line.color;
  const white = 0xf2f5f7;
  const dark = 0x181c22;
  const shell = [];
  const glass = [];

  coloredBox(shell, w, 0.14, d, 0x2b3038, [0, 0.03, 0]);
  coloredBox(shell, w + 0.08, 0.3, d + 0.08, dark, [0, 0.2, 0]);
  coloredBox(shell, 0.1, 0.82, d, color, [-w / 2, 0.74, 0]);
  coloredBox(shell, 0.1, 0.82, d, color, [w / 2, 0.74, 0]);
  coloredBox(shell, w, 0.82, 0.1, color, [0, 0.74, -d / 2]);
  coloredBox(shell, w, 0.82, 0.1, color, [0, 0.74, d / 2]);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      coloredBox(shell, 0.12, h - 0.9, 0.12, white, [sx * (w / 2 - 0.03), 1.75, sz * (d / 2 - 0.03)]);
    }
  }
  // mid pillars
  for (const sx of [-1, 1]) {
    for (const sz of [-0.15, 0.15]) {
      coloredBox(shell, 0.09, h - 1.0, 0.09, white, [sx * (w / 2 - 0.02), 1.85, sz * d]);
    }
  }
  coloredBox(shell, w + 0.04, 0.24, 0.1, white, [0, 2.5, -d / 2]);
  coloredBox(shell, w + 0.04, 0.24, 0.1, white, [0, 2.5, d / 2]);
  coloredBox(shell, w + 0.2, 0.12, d + 0.2, white, [0, h - 0.04, 0]);
  coloredBox(shell, w - 0.4, 0.18, d - 0.5, 0xe4e9ee, [0, h + 0.1, 0]);
  coloredBox(shell, w + 0.22, 0.08, 0.34, color, [0, h - 0.1, d / 2 + 0.02]);
  // hanger
  coloredBox(shell, 0.26, 1.9, 0.26, 0x3a424c, [0, h + 1.0, 0]);
  coloredBox(shell, 0.9, 0.2, 0.6, 0x22272e, [0, h + 1.95, 0]);
  coloredBox(shell, 1.5, 0.14, 0.26, 0x4a525c, [0, h + 1.5, 0]);

  // panoramic glass on all four sides, split by pillars
  for (const sx of [-1, 1]) {
    glassBox(glass, 0.03, 1.28, 1.18, [sx * (w / 2), 1.85, -0.94]);
    glassBox(glass, 0.03, 1.28, 1.18, [sx * (w / 2), 1.85, 0.94]);
  }
  glassBox(glass, 1.9, 1.28, 0.03, [-1.2, 1.85, -d / 2]);
  glassBox(glass, 1.9, 1.28, 0.03, [1.2, 1.85, -d / 2]);
  glassBox(glass, 1.9, 1.28, 0.03, [-1.2, 1.85, d / 2]);
  glassBox(glass, 1.9, 1.28, 0.03, [1.2, 1.85, d / 2]);

  const interior = [];
  coloredBox(interior, w - 0.3, 0.06, d - 0.3, 0x3a4048, [0, 0.12, 0]);
  // perimeter benches
  for (const sx of [-1, 1]) {
    coloredBox(interior, 0.6, 0.16, d - 0.5, 0x2c3a4d, [sx * (w / 2 - 0.42), 0.48, 0]);
    coloredBox(interior, 0.1, 0.62, d - 0.5, 0x2c3a4d, [sx * (w / 2 - 0.14), 0.78, 0]);
  }
  for (const sz of [-1, 1]) {
    coloredBox(interior, w - 1.5, 0.16, 0.6, 0x2c3a4d, [0, 0.48, sz * (d / 2 - 0.42)]);
    coloredBox(interior, w - 1.5, 0.62, 0.1, 0x2c3a4d, [0, 0.78, sz * (d / 2 - 0.14)]);
  }
  coloredBox(interior, 0.06, 0.05, d - 0.5, 0xb7c0c9, [-0.5, 2.2, 0]);
  coloredBox(interior, 0.06, 0.05, d - 0.5, 0xb7c0c9, [0.5, 2.2, 0]);
  coloredBox(interior, 0.06, 1.0, 0.06, 0x8f99a4, [-0.5, 1.7, 0.8]);
  coloredBox(interior, 0.06, 1.0, 0.06, 0x8f99a4, [0.5, 1.7, -0.8]);

  const seats = [];
  const sideZ = [-1.12, -0.75, -0.38, 0, 0.38, 0.75, 1.12];
  for (const z of sideZ) {
    seats.push({ x: -(w / 2 - 0.44), y: 0.1, z, rotY: Math.PI / 2 });
    seats.push({ x: w / 2 - 0.44, y: 0.1, z, rotY: -Math.PI / 2 });
  }
  const endX = [-1.2, -0.6, 0, 0.6, 1.2];
  for (const x of endX) {
    seats.push({ x, y: 0.1, z: -(d / 2 - 0.44), rotY: Math.PI });
    seats.push({ x, y: 0.1, z: d / 2 - 0.44, rotY: 0 });
  }
  // standing room in the middle (counted in the 30 capacity)
  for (let i = 0; i < 6; i++) {
    seats.push({ x: -0.8 + (i % 3) * 0.8, y: 0.1, z: -0.18 + Math.floor(i / 3) * 0.36, standing: true });
  }

  return {
    type: 'tram',
    width: w,
    depth: d,
    height: h,
    hanger: h + 1.95,
    floorHeight: 0.55,
    shellGeo: mergeGeo(shell),
    glassGeo: mergeGeo(glass.map((g) => g.toNonIndexed())),
    interiorGeo: mergeGeo(interior),
    doors: [
      buildDoor(-w / 2, 1.35, -0.92, 'side', color),
      buildDoor(-w / 2, 1.35, 0.92, 'side', color),
      buildDoor(w / 2, 1.35, -0.92, 'side', color),
      buildDoor(w / 2, 1.35, 0.92, 'side', color),
    ],
    seats,
    playerSeat: Math.max(0, seats.findIndex((s) => s.x > 0 && Math.abs(s.rotY) > 1)),
    capacity: line.seats,
    windows: [
      { pos: [w / 2 - 0.09, 1.6, 0], dir: [1, 0, 0] },
      { pos: [-w / 2 + 0.09, 1.6, 0], dir: [-1, 0, 0] },
    ],
  };
}

// A four-seat chair: an open bench hung from the haul rope, with a backrest,
// armrests and a safety bar that comes down over every lap. The bar is its own
// mesh on a pivot at the back of the seat, so it can be raised in the stations
// and lowered for the ride.
function buildChairSpec(line) {
  const color = line.color;
  const white = 0xf2f5f7;
  const dark = 0x1c2127;
  const steel = 0x59636d;
  const shell = [];
  const bar = [];

  // Hanger and grip: the group origin is the seat, the cable 2.95 m above it.
  coloredBox(shell, 0.16, 2.72, 0.16, steel, [0, 1.5, -0.1]);
  coloredBox(shell, 0.74, 0.2, 0.5, 0x22272e, [0, 2.9, -0.1]);
  coloredBox(shell, 1.05, 0.1, 0.24, 0x4a525c, [0, 2.55, -0.1]);

  // Seat frame and bench.
  coloredBox(shell, 3.7, 0.14, 0.92, color, [0, -0.08, 0.16]);
  coloredBox(shell, 3.66, 0.08, 0.98, 0x2b3038, [0, -0.17, 0.16]);
  coloredBox(shell, 3.5, 0.1, 0.14, white, [0, 0.02, 0.62]);
  coloredBox(shell, 3.4, 0.12, 0.12, dark, [0, -0.24, 0.1]);

  // Backrest, top rail and the side hoops.
  coloredBox(shell, 3.7, 0.92, 0.14, color, [0, 0.42, -0.42]);
  coloredBox(shell, 3.55, 0.2, 0.12, white, [0, 0.92, -0.42]);
  for (const sx of [-1, 1]) {
    coloredBox(shell, 0.14, 0.76, 0.18, dark, [sx * 1.83, 0.32, 0.16]);
    coloredBox(shell, 0.14, 0.12, 0.86, dark, [sx * 1.83, 0.72, 0.18]);
    coloredBox(shell, 0.1, 0.5, 0.1, steel, [sx * 1.62, 0.52, -0.38]);
  }
  // A little number plate on the back.
  coloredBox(shell, 0.52, 0.34, 0.06, 0xffe8c8, [0, 0.5, -0.5]);

  // Safety bar, built around its pivot at the back of the seat. In the
  // lowered pose it lies across the riders' laps and their skis.
  coloredBox(bar, 3.24, 0.11, 0.11, 0xffb02e, [0, -0.5, 1.18]);
  coloredBox(bar, 3.0, 0.07, 0.34, 0xffb02e, [0, -1.03, 1.42]);
  for (const sx of [-1, 1]) {
    coloredBox(bar, 0.1, 0.12, 1.45, 0xffb02e, [sx * 1.58, -0.18, 0.58]);
    coloredBox(bar, 0.09, 0.45, 0.09, 0xb67a18, [sx * 1.3, -0.82, 1.32]);
    coloredBox(bar, 0.13, 0.2, 0.13, 0x2a2e34, [sx * 1.58, -0.55, 1.05]);
  }

  const seats = [];
  for (const x of [-1.35, -0.45, 0.45, 1.35]) {
    seats.push({ x, y: -0.62, z: 0.08, rotY: 0 });
  }

  return {
    type: 'chair',
    width: 3.7,
    depth: 1.45,
    height: 1.35,
    hanger: 2.95,
    floorHeight: 0.5,
    shellGeo: mergeGeo(shell),
    barGeo: mergeGeo(bar),
    glassGeo: null,
    interiorGeo: null,
    doors: [],
    seats,
    playerSeat: 0,
    capacity: 4,
    windows: [],
  };
}

// One sliding door panel. `sign` +1/-1 picks the outward side.
function buildDoor(x, width, z, kind, color) {
  const parts = [];
  const panelH = 1.86;
  coloredBox(parts, 0.06, panelH, width, color, [0, 0, 0]);
  coloredBox(parts, 0.08, 0.12, width * 0.8, 0xeef2f5, [0.005, 0.75, 0]);
  coloredBox(parts, 0.08, 0.5, width * 0.6, 0xbcd8e5, [0.005, 0.28, 0]);
  const geo = mergeGeo(parts);
  const mesh = new THREE.Mesh(geo, doorMaterial);
  mesh.castShadow = true;
  mesh.position.set(x, 1.04, z);
  mesh.userData.closedZ = z;
  mesh.userData.slide = -Math.sign(x) * (width + 0.02);
  return mesh;
}

// A cabin group ready for the cable: floor at the origin, doors on both
// sides, seats placed and a seated rider for everyone aboard.
export function buildCabin(line, colorOverride) {
  const spec = cabinSpec({ ...line, color: colorOverride ?? line.color });
  const group = new THREE.Group();

  const shell = new THREE.Mesh(spec.shellGeo, shellMaterial);
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  const isChair = spec.type === 'chair';
  let barPivot = null;
  let barTarget = 1;
  let barAmount = 1;

  if (isChair) {
    // The safety bar hangs from its pivot at the back of the seat and comes
    // down over the riders once the chair leaves the station.
    barPivot = new THREE.Group();
    barPivot.position.set(0, 0.35, -0.55);
    const barMesh = new THREE.Mesh(spec.barGeo, shellMaterial);
    barMesh.castShadow = true;
    barPivot.add(barMesh);
    group.add(barPivot);
  } else {
    const glass = new THREE.Mesh(spec.glassGeo, glassMaterial);
    glass.renderOrder = 3;
    group.add(glass);

    const interior = new THREE.Mesh(spec.interiorGeo, interiorMaterial);
    group.add(interior);

    for (const door of spec.doors) {
      const clone = door.clone();
      clone.position.copy(door.position);
      clone.userData = { ...door.userData };
      group.add(clone);
    }

    // Ski rack across the back of the cabin.
    const rack = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.06), skiRackMaterial);
    bar.position.set(0, 1.18, -spec.depth / 2 - 0.12);
    rack.add(bar);
    const skiGeo = new THREE.BoxGeometry(0.08, 0.02, 1.55);
    const skiMatA = new THREE.MeshStandardMaterial({ color: 0xd7dde3, roughness: 0.4 });
    const skiMatB = new THREE.MeshStandardMaterial({ color: 0xd8443c, roughness: 0.4 });
    for (let i = 0; i < 3; i++) {
      const ski = new THREE.Mesh(skiGeo, i % 2 ? skiMatA : skiMatB);
      ski.position.set(-0.4 + i * 0.36, 1.22, -spec.depth / 2 - 0.1);
      ski.rotation.x = 0.06;
      rack.add(ski);
    }
    group.add(rack);
  }

  const riders = [];
  const doors = group.children.filter((c) => c.userData && c.userData.slide !== undefined);
  let doorOpen = 0;
  let doorTarget = 0;

  const cabin = {
    group,
    spec,
    line,
    riders,
    seatedPlayer: null,
    seatOccupied: new Array(spec.capacity).fill(null),
    doorOpen: 0,
    setDoors(open) {
      if (isChair) {
        barTarget = open ? 0 : 1;
        return;
      }
      doorTarget = open;
    },
    updateDoors(dt) {
      if (isChair) {
        barAmount += (barTarget - barAmount) * Math.min(1, dt * 3.4);
        if (barPivot) barPivot.rotation.x = -1.35 * (1 - barAmount);
        return;
      }
      doorOpen += (doorTarget - doorOpen) * Math.min(1, dt * 6);
      for (const door of doors) {
        door.position.z = door.userData.closedZ + door.userData.slide * doorOpen;
      }
    },
    addRider(seatIndex, palette, opts = {}) {
      const seat = spec.seats[seatIndex];
      if (!seat) return null;
      const mesh = makePerson({ palette: palette || undefined, seated: true });
      mesh.position.set(seat.x, seat.y, seat.z);
      mesh.rotation.y = seat.rotY;
      if (seat.standing) {
        mesh.scale.set(1, 1, 1);
        mesh.position.y = 0.1;
      }
      group.add(mesh);
      const rider = { mesh, seat, seatIndex, ...opts };
      this.riders.push(rider);
      this.seatOccupied[seatIndex] = rider;
      return rider;
    },
    removeRider(rider) {
      const i = this.riders.indexOf(rider);
      if (i >= 0) this.riders.splice(i, 1);
      if (rider.seatIndex >= 0) this.seatOccupied[rider.seatIndex] = null;
      group.remove(rider.mesh);
    },
    freeSeat() {
      for (let i = 0; i < spec.capacity; i++) {
        if (!this.seatOccupied[i]) return i;
      }
      return -1;
    },
  };

  // A light dusting of riders already aboard, so the line never looks empty.
  return cabin;
}

export { glassMaterial, shellMaterial, interiorMaterial };
