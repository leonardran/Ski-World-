/**
 * Demo harness for the day-night cycle (not the game itself).
 *
 * Stands up a small alpine set — terrain, two pistes, a lift with a live
 * queue, and a lit-up village — so the cycle can be watched at any hour:
 * sunrise warmth on the peaks, blue hour, starry nights with floodlit pistes,
 * and the resort filling and emptying through the day.
 *
 * ?hour=6.5&speed=0 renders a frozen morning instead of the live clock.
 */

import * as THREE from '../vendor/three.module.js';
import {
  DayNightCycle,
  createFloodlights,
  VillageLights,
  crowdCountAt,
  crowdLevelAt,
} from '../src/day-night.js';

const params = new URLSearchParams(location.search);
const initialHour = params.has('hour') ? Number(params.get('hour')) : 8.2;
const speedList = [0.25, 1, 4, 12, 40];
let speedIndex = Math.max(0, speedList.indexOf(params.has('speed') ? Number(params.get('speed')) : 1));

/* ------------------------------------------------------------------ */
/* Renderer, scene, cycle                                              */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1, 5000);

const cycle = new DayNightCycle(scene, { hour: initialHour, timeScale: speedList[speedIndex] });
cycle.fog.near = 380;
cycle.fog.far = 3000;

/* ------------------------------------------------------------------ */
/* Terrain                                                             */
/* ------------------------------------------------------------------ */

function hash2(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function noise2(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function heightAt(x, z) {
  const dx1 = (x + 40) / 500;
  const dz1 = (z + 420) / 430;
  const dx2 = (x - 380) / 320;
  const dz2 = (z + 400) / 380;
  const dx3 = (x + 440) / 300;
  const dz3 = (z + 360) / 340;
  const m1 = 300 * Math.exp(-(dx1 * dx1 + dz1 * dz1));
  const m2 = 235 * Math.exp(-(dx2 * dx2 + dz2 * dz2));
  const m3 = 215 * Math.exp(-(dx3 * dx3 + dz3 * dz3));
  const base = m1 + m2 + m3;

  // Ridged noise: gives the massif alpine crests and gullies instead of a
  // smooth dome, so low sun and floodlights have edges to graze.
  const ridge = (1 - Math.abs(noise2(x * 0.003, z * 0.003) * 2 - 1)) - 0.5;
  const ridge2 = (1 - Math.abs(noise2(x * 0.009, z * 0.009) * 2 - 1)) - 0.5;
  const grain = noise2(x * 0.03, z * 0.03) - 0.5;
  const rough = ridge * 90 + ridge2 * 30 + grain * 10;

  // South of z ≈ 200 the terrain settles into the flat village valley.
  const flat = THREE.MathUtils.smoothstep(z, 190, 330);
  return base + rough * Math.min(1, base / 150) * (1 - 0.9 * flat) + flat * 6;
}

const SIZE = 6000;
const terrainGeo = new THREE.PlaneGeometry(SIZE, SIZE, 300, 300);
terrainGeo.rotateX(-Math.PI / 2);
{
  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  terrainGeo.computeVertexNormals();

  // Slope shading: steep faces read as wind-scoured snow, keeping the massif
  // legible under the flat midday sun.
  const normals = terrainGeo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const snowCol = new THREE.Color(0xf3f7ff);
  const shadeCol = new THREE.Color(0xb9c6d9);
  const tint = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const steep = THREE.MathUtils.clamp((0.8 - normals.getY(i)) / 0.38, 0, 1);
    tint.copy(snowCol).lerp(shadeCol, steep * 0.8);
    colors[i * 3] = tint.r;
    colors[i * 3 + 1] = tint.g;
    colors[i * 3 + 2] = tint.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}
const terrain = new THREE.Mesh(
  terrainGeo,
  new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0 })
);
terrain.receiveShadow = true;
terrain.castShadow = true;
scene.add(terrain);

/* ------------------------------------------------------------------ */
/* Pistes                                                              */
/* ------------------------------------------------------------------ */

function drapeCurve(pointsXZ, lift = 0.4) {
  const pts = pointsXZ.map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + lift, z));
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

function ribbon(curve, width, material, segments = 240) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    const half = width / 2;
    const a = p.clone().addScaledVector(side, -half);
    const b = p.clone().addScaledVector(side, half);
    a.y = heightAt(a.x, a.z) + 0.25;
    b.y = heightAt(b.x, b.z) + 0.25;
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
    uvs.push(0, t * 40, 1, t * 40);
    if (i < segments) {
      const l = i * 2;
      indices.push(l, l + 1, l + 2, l + 1, l + 3, l + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

const groomed = new THREE.MeshStandardMaterial({ color: 0xd9e6f6, roughness: 0.68, metalness: 0 });

// Curves run from the village up over the shoulder of the summit.
const runA = drapeCurve([
  [-150, 300], [-95, 200], [-45, 90], [0, -40], [70, -180], [40, -290], [-20, -350],
]);
const runB = drapeCurve([
  [190, 320], [140, 215], [115, 90], [165, -40], [120, -180], [80, -290],
]);
scene.add(ribbon(runA, 26, groomed), ribbon(runB, 26, groomed));

// Signpost at each run's start (plain wooden post with a coloured value).
const signMaterial = new THREE.MeshStandardMaterial({ color: 0x6b4a34, roughness: 0.85 });
function signpost(x, z, rotationY) {
  const group = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.2, 0.4), signMaterial);
  post.position.y = 1.6;
  post.castShadow = true;
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 1.3, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x0e141f, roughness: 0.6 })
  );
  blade.position.y = 3.9;
  group.add(post, blade);
  group.position.set(x, heightAt(x, z), z);
  group.rotation.y = rotationY;
  scene.add(group);
}
signpost(-160, 306, 0.35);
signpost(192, 326, -0.3);

/* ------------------------------------------------------------------ */
/* Lift: cable, chairs, stations, and the queue that follows the clock */
/* ------------------------------------------------------------------ */

const basePos = new THREE.Vector3(95, heightAt(95, 295), 295);
const topPos = new THREE.Vector3(-70, heightAt(-70, -300), -300);
const liftCurve = new THREE.CatmullRomCurve3([
  basePos.clone().add(new THREE.Vector3(0, 11, 0)),
  new THREE.Vector3(75, heightAt(75, 150) + 15, 150),
  new THREE.Vector3(20, heightAt(20, -20) + 17, -20),
  new THREE.Vector3(-25, heightAt(-25, -170) + 17, -170),
  topPos.clone().add(new THREE.Vector3(0, 13, 0)),
]);

const cable = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints(liftCurve.getPoints(160)),
  new THREE.LineBasicMaterial({ color: 0x23272e })
);
scene.add(cable);

const steelMaterial = new THREE.MeshStandardMaterial({ color: 0x2c313a, roughness: 0.6, metalness: 0.6 });
// Support towers.
for (let t = 0.12; t <= 0.9; t += 0.13) {
  const p = liftCurve.getPointAt(t);
  const h = p.y - heightAt(p.x, p.z);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(1, h, 1), steelMaterial);
  tower.position.set(p.x, heightAt(p.x, p.z) + h / 2, p.z);
  tower.castShadow = true;
  scene.add(tower);
}

const hutMaterial = new THREE.MeshStandardMaterial({ color: 0x6b4a34, roughness: 0.85 });
function liftStation(p, lookDir) {
  const group = new THREE.Group();
  const hut = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 13), hutMaterial);
  hut.position.y = 4.5;
  hut.castShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.9, 14.4), steelMaterial);
  roof.position.y = 9.4;
  group.add(hut, roof);
  group.position.copy(p);
  group.rotation.y = Math.atan2(lookDir.x, lookDir.z);
  scene.add(group);
}
liftStation(basePos, liftCurve.getTangentAt(0.02));
liftStation(topPos, liftCurve.getTangentAt(0.98));

const stationLampMaterial = new THREE.MeshStandardMaterial({
  color: 0x1a1c20,
  emissive: 0xffc27a,
  emissiveIntensity: 0,
});
for (const p of [basePos, topPos]) {
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), stationLampMaterial);
  lamp.position.copy(p).add(new THREE.Vector3(0, 9.5, 2.2));
  scene.add(lamp);
}

const chairMaterial = new THREE.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.7 });
const chairs = [];
function makeChair() {
  const group = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 0.18), steelMaterial);
  const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.4, 0.14), steelMaterial);
  hanger.position.y = 1.2;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 1.1), chairMaterial);
  seat.position.y = -0.4;
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.95, 0.14), chairMaterial);
  back.position.set(0, 0.05, -0.55);
  const safetyBar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.12), steelMaterial);
  safetyBar.position.set(0, 0.35, 0.4);
  group.add(bar, hanger, seat, back, safetyBar);
  group.traverse((o) => { o.castShadow = true; });
  scene.add(group);
  return group;
}
for (let i = 0; i < 9; i++) chairs.push(makeChair());

// Queue pool at the base station — the count is driven by time of day.
const queueMax = 12;
const jacketPalette = [0xd8443c, 0x2e6fd8, 0xe8b23a, 0x3fae74, 0x8a4fd0, 0xdd6aa0, 0x27b6c4, 0xe0e4ea];
const queuePool = [];
for (let i = 0; i < queueMax; i++) {
  const figure = new THREE.Group();
  const jacket = new THREE.MeshStandardMaterial({ color: jacketPalette[i % jacketPalette.length], roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.15, 4, 8), jacket);
  body.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshStandardMaterial({ color: 0x2f2f33 }));
  head.position.y = 2.1;
  const skis = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.06, 2.1),
    new THREE.MeshStandardMaterial({ color: 0xf5f8ff, roughness: 0.5 })
  );
  skis.position.y = 0.06;
  figure.add(body, head, skis);
  figure.traverse((o) => { o.castShadow = true; });

  const col = i % 2;
  const row = Math.floor(i / 2);
  const qx = 84 + col * 6;
  const qz = 312 + row * 3.0; // in front of the station, clear of the hut
  figure.position.set(qx, heightAt(qx, qz), qz);
  figure.rotation.y = -0.35 + Math.random() * 0.7;
  figure.visible = false;
  scene.add(figure);
  queuePool.push(figure);
}

/* ------------------------------------------------------------------ */
/* Village                                                             */
/* ------------------------------------------------------------------ */

const villageLights = new VillageLights();
const litMaterials = [];

function gableRoofGeometry(width, depth, rise, baseY) {
  const hw = width / 2 + 0.7;
  const hd = depth / 2 + 0.7;
  const A = [-hw, baseY, -hd];
  const B = [hw, baseY, -hd];
  const C = [hw, baseY, hd];
  const D = [-hw, baseY, hd];
  const E = [-hw, baseY + rise, 0];
  const F = [hw, baseY + rise, 0];
  const triangles = [
    A, E, F, A, F, B, // north slope
    D, C, F, D, F, E, // south slope
    A, D, E, // west gable
    B, F, C, // east gable
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(triangles.flat(), 3));
  geo.computeVertexNormals();
  return geo;
}

const roofMaterial = new THREE.MeshStandardMaterial({ color: 0xeef3fb, roughness: 0.9 });

function chalet(x, z, rotationY) {
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(15, 9, 11),
    new THREE.MeshStandardMaterial({ color: 0x6b4a34, roughness: 0.9 })
  );
  body.position.y = 4.5;
  const roof = new THREE.Mesh(gableRoofGeometry(15, 11, 3.4, 9), roofMaterial);

  const windowMaterial = new THREE.MeshStandardMaterial({
    color: 0x131b2a,
    roughness: 0.35,
    emissive: 0xffb35c,
    emissiveIntensity: 0,
  });
  const windowGeo = new THREE.PlaneGeometry(2.3, 1.6);
  const windowY = 5.4;
  for (let i = -1.8; i <= 1.8; i += 1.8) {
    const win = new THREE.Mesh(windowGeo, windowMaterial);
    win.position.set(i, windowY, 5.56);
    group.add(win);
    const upper = new THREE.Mesh(windowGeo, windowMaterial);
    upper.position.set(i, windowY + 2.2, 5.56);
    group.add(upper);
  }

  body.castShadow = true;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(body, roof);
  group.position.set(x, heightAt(x, z), z);
  group.rotation.y = rotationY;
  group.scale.setScalar(1.3);
  scene.add(group);

  // Each chalet has its own evening rhythm.
  const on = 17.3 + Math.random() * 1.4;
  const lateNight = Math.random() < 0.25;
  villageLights.register(windowMaterial, {
    on,
    off: lateNight ? (1.2 + Math.random() * 2.5) % 24 : 22.6 + Math.random() * 1.5,
  });
  return group;
}

chalet(-165, 360, 0.2);
chalet(-95, 405, -0.15);
chalet(-20, 350, 0.35);
chalet(55, 400, 0.1);
chalet(125, 352, -0.4);
chalet(195, 405, 0.25);
chalet(-235, 420, -0.1);

/* ------------------------------------------------------------------ */
/* Floodlit pistes + village windows follow the clock                  */
/* ------------------------------------------------------------------ */

const floodlights = createFloodlights(scene, [
  { curve: runA, width: 26, from: 0.0, to: 0.7 },
  { curve: runB, width: 26, from: 0.0, to: 0.7 },
], { spacing: 70, height: 12, terrainHeight: heightAt, intensity: 420, distance: 130 });

/* ------------------------------------------------------------------ */
/* Camera (simple orbit)                                               */
/* ------------------------------------------------------------------ */

const orbit = {
  azimuth: 0.02,
  polar: 1.5,
  radius: 800,
  target: new THREE.Vector3(0, 70, -40),
};
let dragging = null;
canvas.addEventListener('pointerdown', (e) => {
  dragging = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  orbit.azimuth -= (e.clientX - dragging.x) * 0.006;
  orbit.polar = THREE.MathUtils.clamp(orbit.polar + (e.clientY - dragging.y) * 0.004, 0.5, 1.48);
  dragging = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', () => { dragging = null; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  orbit.radius = THREE.MathUtils.clamp(orbit.radius * (1 + Math.sign(e.deltaY) * 0.08), 160, 1200);
}, { passive: false });

function updateCamera() {
  const sp = Math.sin(orbit.polar);
  camera.position.set(
    orbit.target.x + orbit.radius * sp * Math.sin(orbit.azimuth),
    orbit.target.y + orbit.radius * Math.cos(orbit.polar),
    orbit.target.z + orbit.radius * sp * Math.cos(orbit.azimuth)
  );
  camera.lookAt(orbit.target);
}
updateCamera();

/* ------------------------------------------------------------------ */
/* HUD                                                                 */
/* ------------------------------------------------------------------ */

const ui = {
  time: document.getElementById('time'),
  phase: document.getElementById('phase'),
  elev: document.getElementById('elev'),
  crowd: document.getElementById('crowd'),
  lit: document.getElementById('lit'),
  flood: document.getElementById('flood'),
  scrub: document.getElementById('scrub'),
  speed: document.getElementById('speed-readout'),
};

ui.scrub.value = initialHour;
ui.scrub.addEventListener('input', () => cycle.setHour(Number(ui.scrub.value)));

function setSpeed(index) {
  speedIndex = THREE.MathUtils.clamp(index, 0, speedList.length - 1);
  cycle.setTimeScale(speedList[speedIndex]);
  ui.speed.textContent = `×${speedList[speedIndex]}`;
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') { cycle.addHours(1); e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { cycle.addHours(-1); e.preventDefault(); }
  else if (e.key === ']') setSpeed(speedIndex + 1);
  else if (e.key === '[') setSpeed(speedIndex - 1);
  else if (e.key === 'p' || e.key === 'P') cycle.paused = !cycle.paused;
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Exposed for quick manual checks from the console (orbit/scrub from tests).
window.skiDayNight = { cycle, floodlights, villageLights, orbit, setHour: (h) => cycle.setHour(h) };

/* ------------------------------------------------------------------ */
/* Main loop                                                           */
/* ------------------------------------------------------------------ */

const three = new THREE.Clock();

function render() {
  const dt = Math.min(three.getDelta(), 0.1);
  const elapsed = three.elapsedTime;

  cycle.update(dt, camera);
  floodlights.update(cycle.hour, cycle.getSunElevation());
  const litCount = villageLights.update(cycle.hour);
  stationLampMaterial.emissiveIntensity = floodlights.getLevel() > 0.2 ? 2.2 : 0;

  // Crowd queue grows and empties with the schedule.
  const inLine = crowdCountAt(cycle.hour, queueMax);
  for (let i = 0; i < queueMax; i++) queuePool[i].visible = i < inLine;

  // Chairs keep running all day.
  for (let i = 0; i < chairs.length; i++) {
    const t = (elapsed * 0.014 + i / chairs.length) % 1;
    const p = liftCurve.getPointAt(t);
    const tan = liftCurve.getTangentAt(t);
    const chair = chairs[i];
    chair.position.copy(p).setY(p.y - 2.1);
    chair.rotation.y = Math.atan2(tan.x, tan.z);
  }

  // HUD.
  const phase = cycle.getPhase();
  ui.time.textContent = cycle.getTimeString();
  ui.phase.textContent = phase;
  ui.phase.className = 'phase ' + (phase === 'Night' || phase === 'Blue hour' ? 'night' : phase === 'Daytime' ? 'day' : '');
  ui.elev.textContent = `${cycle.getSunElevation() >= 0 ? '+' : ''}${(cycle.getSunElevation() * 57.3).toFixed(0)}°`;
  ui.crowd.textContent = `${inLine} in line · ${crowdLevelAt(cycle.hour)}`;
  ui.lit.textContent = `${litCount} / ${villageLights.count} on`;
  ui.flood.textContent = floodlights.getLevel() > 0.2 ? 'on' : 'off';
  if (document.activeElement !== ui.scrub) ui.scrub.value = cycle.hour;

  updateCamera();
  renderer.render(scene, camera);
  requestAnimationFrame(render);
}

setSpeed(speedIndex);
render();