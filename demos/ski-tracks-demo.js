/**
 * Demo harness for the ski-track system (not the game itself).
 *
 * A clean mountain slope with the real terrain and skier, so the marks come
 * from the same physics the game uses: carve arcs on the pistes, skid marks
 * under braking, and a plowed trough with a powder plume off-piste. Ski down,
 * make some turns, and come back the same way: the run keeps what earlier
 * passes left on it until the marks slowly fade away.
 *
 * ?start=x,z&heading=deg places the skier; nothing else is needed.
 */

import * as THREE from '../vendor/three.module.js';
import { Terrain } from '../src/terrain.js';
import { Skier } from '../src/skier.js';
import { SkiTracks } from '../src/tracks.js';

const params = new URLSearchParams(location.search);

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 9000);

/* --- the mountain ----------------------------------------------------- */

const terrain = new Terrain();
terrain.build();
scene.add(terrain.mesh);

/* --- light and sky ---------------------------------------------------- */

const SUN_DIR = new THREE.Vector3(-0.52, 0.46, 0.62).normalize();

scene.fog = new THREE.FogExp2(0xd2e2f2, 0.00022);

const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6f7c8c, 0.95);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2dd, 3.1);
sun.castShadow = true;
const shadowSpan = 180;
sun.shadow.camera.left = -shadowSpan;
sun.shadow.camera.right = shadowSpan;
sun.shadow.camera.top = shadowSpan;
sun.shadow.camera.bottom = -shadowSpan;
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 1400;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.9;
scene.add(sun, sun.target);

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = `
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 top = vec3(0.07, 0.22, 0.48);
  vec3 horizon = vec3(0.78, 0.87, 0.96);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(horizon, top, pow(h, 0.46));
  col = mix(col, horizon * 0.9, smoothstep(0.0, -0.12, d.y));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(6500, 32, 18),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
  })
);
sky.frustumCulled = false;
scene.add(sky);

// A ring of far peaks so the white slope meets the sky along a real skyline.
{
  const radius = 4200;
  const segments = 220;
  const top = [];
  const positions = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const wave = 0.5 + 0.32 * Math.sin(a * 2.1 + 1.3) + 0.18 * Math.sin(a * 5.3 - 0.6);
    top.push(260 + 640 * Math.max(0.08, wave));
  }
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    positions.push(x, -400, z, x, top[i], z);
  }
  const idx = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const ridge = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color: 0x93a9c2, side: THREE.DoubleSide, fog: true })
  );
  scene.add(ridge);
}

/* --- the skier -------------------------------------------------------- */

// The demo slope has no trees or buildings to hit, so the skier gets a world
// that answers the one question it asks: what is in the way here?
const emptySlope = { collide: () => null };

const skier = new Skier(scene, terrain, emptySlope);
skier.reset(true);

if (params.has('start')) {
  const [x, z] = params.get('start').split(',').map(Number);
  if (Number.isFinite(x) && Number.isFinite(z)) {
    skier.pos.set(x, terrain.heightAt(x, z) + 0.05, z);
    if (params.has('heading')) skier.heading = THREE.MathUtils.degToRad(Number(params.get('heading')));
    skier.cameraSnap = true;
  }
}

/* --- the marks -------------------------------------------------------- */

const tracks = new SkiTracks(scene, { terrain });

// Handy from the console while trying the demo out.
window.__ski = { scene, terrain, skier, tracks };

/* --- input ------------------------------------------------------------ */

const keys = Object.create(null);

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys[e.code] = true;
  if (e.code === 'KeyC') skier.cameraMode = skier.cameraMode === 0 ? 1 : 0;
  if (e.code === 'KeyR') skier.reset(true);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
});

function getInput() {
  const lean = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  return {
    lean,
    tuck: !!(keys.KeyW || keys.ArrowUp),
    brake: !!(keys.KeyS || keys.ArrowDown),
    jump: keys.Space,
  };
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* --- loop ------------------------------------------------------------- */

const dom = {
  speed: document.getElementById('speed'),
  snow: document.getElementById('snow'),
  depth: document.getElementById('depth'),
  marks: document.getElementById('marks'),
};

const clock = new THREE.Clock();
let hudTimer = 0;

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 20);

  skier.update(dt, getInput(), camera);
  tracks.update(dt, skier);

  sky.position.copy(camera.position);
  sun.target.position.copy(skier.pos);
  sun.target.updateMatrixWorld();
  sun.position.copy(skier.pos).addScaledVector(SUN_DIR, 620);
  sun.updateMatrixWorld();

  renderer.render(scene, camera);

  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.2;
    dom.speed.innerHTML = `${Math.round(skier.speedKmh)} <small>km/h</small>`;
    const s = tracks.surfaceAt(skier.pos.x, skier.pos.z);
    dom.snow.textContent = s.type === 'powder' ? 'Powder' : 'Groomed piste';
    dom.depth.innerHTML = `${s.depth.toFixed(2)} <small>m</small>`;
    dom.marks.textContent = tracks.markCount.toLocaleString('en-US');
  }
}

frame();