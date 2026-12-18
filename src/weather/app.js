// Entry point for the weather build: the renderer, the camera, and the frame
// loop that feeds the weather into the mountain.
//
// The page exists to show the weather system working at mountain scale: fly
// around, switch between sunshine, cloud, a snowstorm and valley fog, and watch
// visibility, the snow surface and the lift board react. Nothing here is
// weather gameplay — this is the system and the proof it drives the scene.

import * as THREE from 'three';
import { WeatherSystem, REGIMES } from './weather.js';
import { computePalette, makePalette } from './palette.js';
import { SnowConditions } from './snowpack.js';
import { LiftOperations } from './liftops.js';
import { Sky } from './sky.js';
import { Terrain } from './terrain.js';
import { Clouds } from './clouds.js';
import { FogBanks } from './fogbanks.js';
import { Snowfall } from './snowfall.js';
import { Hud } from './hud.js';
import { DroneControls } from './controls.js';
import { terrainHeight } from './height.js';

const stage = document.getElementById('stage');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x0b1020);
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd9e9f8, 0.00012);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1, 14000);

// A shoulder of the eastern ridge, looking across the valley at the main
// massif: the whole mountain in one frame.
const start = new THREE.Vector3(650, terrainHeight(650, 620) + 240, 620);
const target = new THREE.Vector3(-280, 250, -430);
const startYaw = Math.atan2(target.x - start.x, target.z - start.z);
const startPitch = Math.atan2(
  target.y - start.y,
  Math.hypot(target.x - start.x, target.z - start.z),
);

const controls = new DroneControls(camera, renderer.domElement, {
  position: start,
  yaw: startYaw,
  pitch: startPitch,
});

// `?weather=storm` (or any regime id) starts the mountain in that weather,
// which is how a particular front can be linked to or checked on its own.
const requested = new URLSearchParams(window.location.search).get('weather');
const startRegime = requested && REGIMES[requested] ? requested : 'sunny';
const weather = new WeatherSystem({ start: startRegime });
const snow = new SnowConditions();
const lifts = new LiftOperations();
const palette = makePalette();

const sky = new Sky(scene);
const terrain = new Terrain(scene);
const clouds = new Clouds(scene);
const fogBanks = new FogBanks(scene);
const snowfall = new Snowfall(scene);

const hud = new Hud({
  lifts: lifts.lifts,
  onRegime: (id) => weather.setRegime(id),
});

weather.onChange = (snapshot) => hud.announceWeather(snapshot);
lifts.onChange = (summary) => hud.announceLift(summary.lastChange);

// Weather hotkeys, so the system can be auditioned without waiting for the
// mountain to cycle through its fronts.
const HOTKEYS = {
  Digit1: 'sunny',
  Digit2: 'overcast',
  Digit3: 'storm',
  Digit4: 'valleyFog',
};

window.addEventListener('keydown', (event) => {
  if (event.repeat || event.target instanceof HTMLInputElement) return;
  if (HOTKEYS[event.code]) weather.setRegime(HOTKEYS[event.code]);
  if (event.code === 'KeyH') hud.toggle();
});

function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.08);

  controls.update(dt);
  weather.update(dt);
  snow.update(dt, weather);
  lifts.update(dt, weather);

  computePalette(weather, palette);

  sky.update(dt, weather, palette, camera);
  terrain.update(dt, weather, palette, snow, camera, sky.sunDirection);
  clouds.update(dt, weather, palette, camera);
  fogBanks.update(dt, weather, palette, camera);
  snowfall.update(dt, weather, palette, camera, sky.sunDirection);

  // Scene fog serves the sprites and points; the terrain integrates its own
  // height fog, so this is only the uniform haze.
  scene.fog.color.copy(palette.fog);
  scene.fog.density = weather.extinction;

  hud.update(dt, weather, lifts.summary(), snow);

  renderer.render(scene, camera);
}

renderer.setAnimationLoop(frame);

// Make the simulation reachable from a console for tuning; the other systems in
// the game read the same objects.
window.skiWeather = { weather, snow, lifts, palette, camera, scene, snowfall, hud };
