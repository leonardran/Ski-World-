/**
 * Ski World — day-night cycle.
 *
 * Owns the sky dome, sun, moon, star field, ambient light, fog colour and all
 * time-of-day colour grading. Also drives the two world features that follow
 * the clock: floodlit pistes and lit village windows, and exposes the crowd
 * curve that lift queues read so the resort is quiet at dawn and packed at
 * mid-morning.
 *
 *   import { DayNightCycle, createFloodlights, VillageLights, crowdCountAt }
 *     from './src/day-night.js';
 *
 *   const cycle = new DayNightCycle(scene, { hour: 9.5 });
 *   const floodlights = createFloodlights(scene, runs, { terrainHeight });
 *   const villageLights = new VillageLights();
 *   villageLights.register(chalet.windowMaterials, { on: 17.6, off: 23.2 });
 *
 *   // per frame
 *   cycle.update(dt, camera);
 *   floodlights.update(cycle.hour, cycle.getSunElevation());
 *   const lit = villageLights.update(cycle.hour);
 *   const queueSize = crowdCountAt(cycle.hour, 24);
 *
 * Time scale: 1x is a full simulated day in 24 real minutes.
 */

import * as THREE from '../vendor/three.module.js';

const TWO_PI = Math.PI * 2;
const DAY_SECONDS_AT_1X = 24 * 60; // 24 real minutes
const HOURS_PER_SECOND_AT_1X = 24 / DAY_SECONDS_AT_1X;

const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _sunDir = new THREE.Vector3();
const _moonDir = new THREE.Vector3();

/* ------------------------------------------------------------------ */
/* Sky and light keyframes                                             */
/* ------------------------------------------------------------------ */

// Colours are authored in sRGB hex. Hours wrap at 24.
const LIGHT_STOPS = [
  // Midnight: deep blue-black, starlight, faint snow bounce.
  { h: 0.0, top: 0x050913, horizon: 0x0b1530, sun: 0x000000, sunI: 0, hemiSky: 0x1c2748, hemiGround: 0x0a0e1c, hemiI: 0.18, moonI: 0.38, star: 1.0, fog: 0x0a1226 },
  // Pre-dawn.
  { h: 4.5, top: 0x071022, horizon: 0x16244a, sun: 0x223055, sunI: 0.0, hemiSky: 0x233258, hemiGround: 0x0e1424, hemiI: 0.18, moonI: 0.26, star: 0.9, fog: 0x101a34 },
  // First hint of warmth behind the east ridge.
  { h: 5.6, top: 0x1c2450, horizon: 0x5a3a62, sun: 0x6a4a70, sunI: 0.02, hemiSky: 0x4a5a8a, hemiGround: 0x1c2030, hemiI: 0.34, moonI: 0.1, star: 0.5, fog: 0x4a4a5e },
  // Sunrise: warm orange light spilling over the peaks, cool blue shadow.
  { h: 6.2, top: 0x4a4a8a, horizon: 0xff9a5a, sun: 0xffa060, sunI: 0.9, hemiSky: 0x9aa8d0, hemiGround: 0x4a4a52, hemiI: 0.55, moonI: 0, star: 0.06, fog: 0xc9a08e },
  { h: 6.9, top: 0x7fa5d8, horizon: 0xffc088, sun: 0xffc07a, sunI: 1.6, hemiSky: 0xc8d4ea, hemiGround: 0x7a7a80, hemiI: 0.8, moonI: 0, star: 0, fog: 0xeed6c0 },
  // Morning through afternoon.
  { h: 8.5, top: 0x8fc0e8, horizon: 0xffe0c0, sun: 0xffe6c4, sunI: 2.1, hemiSky: 0xd8e8ff, hemiGround: 0xa8a89a, hemiI: 0.95, moonI: 0, star: 0, fog: 0xecf2ff },
  { h: 12.0, top: 0x76b4e8, horizon: 0xd8ecff, sun: 0xfff6e6, sunI: 2.9, hemiSky: 0xcfe6ff, hemiGround: 0xb8bcc4, hemiI: 1.1, moonI: 0, star: 0, fog: 0xe8f4ff },
  { h: 15.5, top: 0x86bce4, horizon: 0xe2eefc, sun: 0xfff0d8, sunI: 2.3, hemiSky: 0xd0e4f8, hemiGround: 0xb0b6c0, hemiI: 1.0, moonI: 0, star: 0, fog: 0xe6f2fc },
  // Golden hour and sunset.
  { h: 17.3, top: 0x8aa8d8, horizon: 0xffc890, sun: 0xffb070, sunI: 1.5, hemiSky: 0xa8b4d4, hemiGround: 0x70707a, hemiI: 0.75, moonI: 0, star: 0, fog: 0xf0d0b4 },
  { h: 18.1, top: 0x5b6aa8, horizon: 0xff7a3c, sun: 0xff9a55, sunI: 1.2, hemiSky: 0x8a90b8, hemiGround: 0x3e3a44, hemiI: 0.52, moonI: 0, star: 0.02, fog: 0xd8a894 },
  { h: 18.8, top: 0x33406e, horizon: 0xc05a48, sun: 0xe07a50, sunI: 0.35, hemiSky: 0x6a76a0, hemiGround: 0x2a2a38, hemiI: 0.4, moonI: 0, star: 0.25, fog: 0x9a7480 },
  // Blue hour.
  { h: 19.4, top: 0x16264e, horizon: 0x4a5a90, sun: 0x6a6aa0, sunI: 0.06, hemiSky: 0x46527e, hemiGround: 0x141828, hemiI: 0.3, moonI: 0.12, star: 0.4, fog: 0x2c3a60 },
  { h: 20.3, top: 0x0a1230, horizon: 0x1a2c58, sun: 0x000000, sunI: 0, hemiSky: 0x24345c, hemiGround: 0x0a0e1e, hemiI: 0.17, moonI: 0.34, star: 0.85, fog: 0x142040 },
  // Night again.
  { h: 22.0, top: 0x060b1c, horizon: 0x0d1836, sun: 0x000000, sunI: 0, hemiSky: 0x1c2748, hemiGround: 0x0a0e1c, hemiI: 0.16, moonI: 0.4, star: 1.0, fog: 0x0c1630 },
];

const CROWD_STOPS = [
  [0, 0.02], [5, 0.03], [6.3, 0.07], [7.4, 0.32], [8.8, 0.9], [10.2, 1.0],
  [12, 0.78], [13.5, 0.6], [15.5, 0.42], [16.6, 0.5], [18.2, 0.62],
  [19.6, 0.38], [21, 0.1], [22.5, 0.04], [24, 0.02],
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function wrapHour(hour) {
  return ((hour % 24) + 24) % 24;
}

function sampleLighting(hour, out) {
  const h = wrapHour(hour);
  let i = 0;
  while (i < LIGHT_STOPS.length - 1 && LIGHT_STOPS[i + 1].h <= h) i++;
  const a = LIGHT_STOPS[i];
  const b = LIGHT_STOPS[(i + 1) % LIGHT_STOPS.length];
  let span = b.h - a.h;
  if (span <= 0) span += 24;
  const u = THREE.MathUtils.clamp(span > 0 ? (h - a.h) / span : 0, 0, 1);
  const t = smooth(u);

  out.top.setHex(a.top).lerp(_colorA.setHex(b.top), t);
  out.horizon.setHex(a.horizon).lerp(_colorA.setHex(b.horizon), t);
  out.sun.setHex(a.sun).lerp(_colorA.setHex(b.sun), t);
  out.hemiSky.setHex(a.hemiSky).lerp(_colorA.setHex(b.hemiSky), t);
  out.hemiGround.setHex(a.hemiGround).lerp(_colorA.setHex(b.hemiGround), t);
  out.fog.setHex(a.fog).lerp(_colorA.setHex(b.fog), t);

  out.sunI = lerp(a.sunI, b.sunI, t);
  out.moonI = lerp(a.moonI, b.moonI, t);
  out.hemiI = lerp(a.hemiI, b.hemiI, t);
  out.star = lerp(a.star, b.star, t);
  return out;
}

function makeLightingSample() {
  return {
    top: new THREE.Color(),
    horizon: new THREE.Color(),
    sun: new THREE.Color(),
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    fog: new THREE.Color(),
    sunI: 0,
    moonI: 0,
    hemiI: 0,
    star: 0,
  };
}

/* ------------------------------------------------------------------ */
/* Star field                                                          */
/* ------------------------------------------------------------------ */

function createStarField(count = 1800, radius = 820) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const theta = Math.random() * TWO_PI;
    // Bias stars toward the zenith so the horizon stays clean.
    const y = 0.04 + 0.96 * Math.pow(Math.random(), 0.65);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    positions[i * 3 + 0] = Math.cos(theta) * r * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(theta) * r * radius;

    const warmth = Math.random();
    const brightness = 0.55 + Math.random() * 0.45;
    colors[i * 3 + 0] = brightness * (0.82 + warmth * 0.18);
    colors[i * 3 + 1] = brightness * 0.9;
    colors[i * 3 + 2] = brightness * (1.0 - warmth * 0.12);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 1.7,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.name = 'stars';
  return points;
}

/* ------------------------------------------------------------------ */
/* Sky dome                                                            */
/* ------------------------------------------------------------------ */

function createGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.22, 'rgba(255,255,255,0.5)');
  gradient.addColorStop(0.55, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSkyDome() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(0x6a8fd0) },
      uHorizon: { value: new THREE.Color(0xffd8b0) },
      uSunColor: { value: new THREE.Color(0xffb070) },
      uSunDir: { value: new THREE.Vector3(0, 0.5, -1) },
      uGlow: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uGlow;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float up = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(up, 0.55));

        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        float halo = pow(sd, 6.0) * 0.35 + pow(sd, 120.0) * 1.5;
        col += uSunColor * halo * uGlow;

        // Soft darkening under the horizon so the dome reads as air, not void.
        col *= mix(0.35, 1.0, smoothstep(-0.35, 0.02, d.y));

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), material);
  dome.name = 'sky-dome';
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return dome;
}

/* ------------------------------------------------------------------ */
/* DayNightCycle                                                       */
/* ------------------------------------------------------------------ */

export class DayNightCycle {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.hour = wrapHour(options.hour ?? 8);
    this.timeScale = options.timeScale ?? 1;
    this.paused = false;
    this.sunElevation = 0;

    this._sample = makeLightingSample();

    // Atmosphere.
    if (!scene.fog) scene.fog = new THREE.Fog(0xdcecff, 260, 1900);
    this.fog = scene.fog;
    if (!scene.background) scene.background = new THREE.Color(0xdcecff);
    this.background = scene.background;

    // Sky.
    this.sky = createSkyDome();
    scene.add(this.sky);

    // Stars rotate slowly with the night sky.
    this.stars = createStarField();
    scene.add(this.stars);

    // Sun and moon discs.
    const discMaterial = () =>
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      });
    this.sunDisc = new THREE.Mesh(new THREE.CircleGeometry(16, 32), discMaterial());
    this.moonDisc = new THREE.Mesh(new THREE.CircleGeometry(11, 32), discMaterial());
    this.sunDisc.name = 'sun-disc';
    this.moonDisc.name = 'moon-disc';
    this.sunDisc.frustumCulled = false;
    this.moonDisc.frustumCulled = false;
    scene.add(this.sunDisc, this.moonDisc);

    const glowTexture = createGlowTexture();
    this.sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0xffd0a0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    this.sunGlow.scale.setScalar(170);
    this.moonGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0xcfe0ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    this.moonGlow.scale.setScalar(70);
    scene.add(this.sunGlow, this.moonGlow);

    // Key light.
    this.sun = new THREE.DirectionalLight(0xffffff, 2.9);
    this.sun.name = 'sun';
    this.sun.castShadow = options.shadows !== false;
    if (this.sun.castShadow) {
      const shadow = this.sun.shadow;
      shadow.mapSize.set(2048, 2048);
      shadow.camera.left = -420;
      shadow.camera.right = 420;
      shadow.camera.top = 420;
      shadow.camera.bottom = -420;
      shadow.camera.near = 20;
      shadow.camera.far = 1200;
      shadow.bias = -0.0004;
      shadow.normalBias = 0.12;
      shadow.radius = 2;
    }
    this.sun.target.position.set(options.lightTarget?.x ?? 0, 0, options.lightTarget?.z ?? 0);
    scene.add(this.sun, this.sun.target);

    // Moonlight: dim, cool, no shadows (floodlights own the night).
    this.moon = new THREE.DirectionalLight(0x9fb4e8, 0);
    this.moon.name = 'moon';
    scene.add(this.moon, this.moon.target);
    this.moon.target.position.copy(this.sun.target.position);

    // Ambient bounce from snow.
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    this.hemi.name = 'sky-bounce';
    scene.add(this.hemi);

    this.update(0);
  }

  /** Advance the clock and push the new lighting state into the scene. */
  update(dt = 0, camera = null) {
    if (!this.paused) {
      this.hour = wrapHour(this.hour + dt * HOURS_PER_SECOND_AT_1X * this.timeScale);
    }

    const hour = this.hour;
    const s = sampleLighting(hour, this._sample);
    const sunDir = this.getSunDirection(_sunDir);
    const moonDir = this.getMoonDirection(_moonDir);
    const elevation = sunDir.y;
    this.sunElevation = elevation;

    const uniforms = this.sky.material.uniforms;
    uniforms.uTop.value.copy(s.top);
    uniforms.uHorizon.value.copy(s.horizon);
    uniforms.uSunColor.value.copy(s.sun);
    uniforms.uSunDir.value.copy(sunDir);

    // Warm glow peaks while the sun sits just above the horizon.
    const lowSun = 1 - THREE.MathUtils.smoothstep(Math.abs(elevation), 0.02, 0.42);
    const sunVisible = THREE.MathUtils.smoothstep(elevation, -0.06, 0.02);
    uniforms.uGlow.value = lowSun * sunVisible;

    // Directional lights.
    this.sun.color.copy(s.sun);
    this.sun.intensity = s.sunI;
    this.sun.position.copy(sunDir).multiplyScalar(360);

    this.moon.color.setHex(0x9fb4e8);
    this.moon.intensity = s.moonI;
    this.moon.position.copy(moonDir).multiplyScalar(360);

    this.hemi.color.copy(s.hemiSky);
    this.hemi.groundColor.copy(s.hemiGround);
    this.hemi.intensity = s.hemiI;

    this.fog.color.copy(s.fog);
    this.background.copy(s.horizon);

    // Night sky.
    this.stars.material.opacity = s.star;
    this.stars.rotation.y = hour * 0.03;
    this.stars.visible = s.star > 0.01;

    const moonVisible = THREE.MathUtils.smoothstep(moonDir.y, 0.0, 0.08);
    this.moonDisc.material.opacity = moonVisible * s.star;
    this.moonDisc.visible = this.moonDisc.material.opacity > 0.01;

    this.sunDisc.material.color.copy(s.sun).multiplyScalar(1.4);
    this.sunDisc.material.opacity = sunVisible;
    this.sunDisc.visible = sunVisible > 0.01;

    this.sunGlow.material.color.copy(s.sun).lerp(_colorB.setHex(0xffe0b0), 0.45);
    this.sunGlow.material.opacity = sunVisible * (0.3 + 0.7 * lowSun);
    this.sunGlow.visible = this.sunGlow.material.opacity > 0.01;
    this.moonGlow.material.opacity = this.moonDisc.material.opacity * 0.4;
    this.moonGlow.visible = this.moonGlow.material.opacity > 0.01;

    // Keep the sky centred on the viewer.
    if (camera) {
      this.sky.position.copy(camera.position);
      this.stars.position.copy(camera.position);
      this.sunDisc.position.copy(camera.position).addScaledVector(sunDir, 780);
      this.moonDisc.position.copy(camera.position).addScaledVector(moonDir, 780);
      this.sunGlow.position.copy(this.sunDisc.position);
      this.moonGlow.position.copy(this.moonDisc.position);
      this.sunDisc.quaternion.copy(camera.quaternion);
      this.moonDisc.quaternion.copy(camera.quaternion);
    } else {
      this.sunDisc.position.copy(sunDir).multiplyScalar(780);
      this.moonDisc.position.copy(moonDir).multiplyScalar(780);
      this.sunGlow.position.copy(this.sunDisc.position);
      this.moonGlow.position.copy(this.moonDisc.position);
      this.sunDisc.lookAt(0, 0, 0);
      this.moonDisc.lookAt(0, 0, 0);
    }

    return this;
  }

  /** Unit vector toward the sun; y < 0 means the sun is below the horizon. */
  getSunDirection(target = new THREE.Vector3()) {
    const angle = ((this.hour - 6) / 12) * Math.PI;
    return target.set(Math.cos(angle), Math.sin(angle) * 0.92, 0.7).normalize();
  }

  /** Unit vector toward the moon, roughly opposite the sun. */
  getMoonDirection(target = new THREE.Vector3()) {
    const angle = ((this.hour - 18) / 12) * Math.PI;
    return target.set(Math.cos(angle), Math.sin(angle) * 0.75, -0.45).normalize();
  }

  getSunElevation() {
    return this.sunElevation;
  }

  setHour(hour) {
    this.hour = wrapHour(hour);
    this.update(0);
    return this;
  }

  addHours(hours) {
    this.setHour(this.hour + hours);
    return this;
  }

  setTimeScale(scale) {
    this.timeScale = Math.max(0, scale);
    return this;
  }

  setPaused(paused) {
    this.paused = paused;
    return this;
  }

  getTimeString() {
    const h = Math.floor(this.hour);
    const m = Math.min(59, Math.floor((this.hour - h) * 60));
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  /** Human-readable slice of the day, matched to the colour keyframes. */
  getPhase() {
    const h = this.hour;
    if (h >= 5.2 && h < 7.0) return 'Sunrise';
    if (h >= 7.0 && h < 17.2) return 'Daytime';
    if (h >= 17.2 && h < 18.65) return 'Sunset';
    if (h >= 18.65 && h < 20.3) return 'Blue hour';
    return 'Night';
  }
}

/* ------------------------------------------------------------------ */
/* Crowd curve                                                         */
/* ------------------------------------------------------------------ */

/** Resort busyness, 0 (empty) to 1 (peak), for a given hour. */
export function crowdFactorAt(hour) {
  const h = wrapHour(hour);
  let i = 0;
  while (i < CROWD_STOPS.length - 1 && CROWD_STOPS[i + 1][0] <= h) i++;
  const a = CROWD_STOPS[i];
  const b = CROWD_STOPS[Math.min(i + 1, CROWD_STOPS.length - 1)];
  const span = b[0] - a[0];
  const u = span > 0 ? THREE.MathUtils.clamp((h - a[0]) / span, 0, 1) : 0;
  return lerp(a[1], b[1], smooth(u));
}

/** How many people are standing in a lift queue of capacity `max`. */
export function crowdCountAt(hour, max) {
  return Math.max(0, Math.round(max * crowdFactorAt(hour)));
}

/** Name for the current crowd level, for HUDs and signage. */
export function crowdLevelAt(hour) {
  const f = crowdFactorAt(hour);
  if (f < 0.15) return 'Empty';
  if (f < 0.4) return 'Quiet';
  if (f < 0.7) return 'Steady';
  if (f < 0.9) return 'Busy';
  return 'Peak hour';
}

/* ------------------------------------------------------------------ */
/* Floodlit pistes                                                     */
/* ------------------------------------------------------------------ */

const floodPole = new THREE.CylinderGeometry(0.16, 0.24, 1, 6);
floodPole.translate(0, 0.5, 0);
const floodLamp = new THREE.BoxGeometry(1.3, 0.35, 0.8);
const floodPoleMaterial = new THREE.MeshStandardMaterial({
  color: 0x3a3f47,
  roughness: 0.75,
  metalness: 0.45,
});

/**
 * Place floodlight masts along groomed runs and switch them on after sunset.
 *
 * `runs` is a list of `{ curve, width }`, where curve is a THREE.Curve that
 * follows the piste surface. Pass `terrainHeight(x, z)` so masts planted off
 * the piste edge stand on the ground.
 */
export function createFloodlights(scene, runs, options = {}) {
  const group = new THREE.Group();
  group.name = 'piste-floodlights';
  scene.add(group);

  const spacing = options.spacing ?? 38;
  const mastHeight = options.height ?? 13;
  const baseColour = options.color ?? 0xffd6a0;
  const maxIntensity = options.intensity ?? 420;
  const distance = options.distance ?? 125;
  const coneAngle = options.angle ?? 0.72;

  const lampMaterial = new THREE.MeshStandardMaterial({
    color: 0x191a1c,
    emissive: 0xffd9a0,
    emissiveIntensity: 0,
    roughness: 0.55,
  });

  const spots = [];
  const terrainHeight = options.terrainHeight ?? null;

  for (const run of runs) {
    const curve = run.curve;
    const width = run.width ?? 24;
    const length = curve.getLength() * ((run.to ?? 1) - (run.from ?? 0));
    const masts = Math.max(2, Math.round(length / spacing));

    for (let i = 0; i <= masts; i++) {
      const t = THREE.MathUtils.clamp(i / masts, run.from ?? 0, run.to ?? 0.999);
      const piste = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      const sideSign = i % 2 === 0 ? 1 : -1;
      const foot = piste.clone().addScaledVector(side, sideSign * (width * 0.5 + 4));
      if (terrainHeight) foot.y = terrainHeight(foot.x, foot.z);

      const mast = new THREE.Mesh(floodPole, floodPoleMaterial);
      mast.position.set(foot.x, foot.y, foot.z);
      mast.scale.y = mastHeight;
      mast.castShadow = true;
      group.add(mast);

      const lamp = new THREE.Mesh(floodLamp, lampMaterial);
      lamp.position.set(foot.x, foot.y + mastHeight - 0.5, foot.z);
      lamp.lookAt(piste.x, piste.y, piste.z);
      group.add(lamp);

      const spot = new THREE.SpotLight(baseColour, 0, distance, coneAngle, 0.6, 1.4);
      spot.position.set(foot.x, foot.y + mastHeight - 0.5, foot.z);
      spot.target.position.copy(piste);
      group.add(spot, spot.target);
      spots.push(spot);
    }
  }

  let level = 0;

  return {
    group,
    lights: spots,
    /** Fade the masts in as the sun dips, out after sunrise. */
    update(hour, sunElevation = 0) {
      const target = THREE.MathUtils.smoothstep(-sunElevation, 0.0, 0.12);
      level = target;
      lampMaterial.emissiveIntensity = target * 3.2;
      for (const spot of spots) spot.intensity = maxIntensity * target;
      return level;
    },
    getLevel() {
      return level;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Village window lights                                               */
/* ------------------------------------------------------------------ */

/**
 * Tracks which buildings are lit at a given hour. Register each building's
 * window material (or array of materials) with its own on/off hours — some
 * chalets close early, the hotel bar stays lit past midnight.
 */
export class VillageLights {
  constructor() {
    this.entries = [];
  }

  /**
   * target: an emissive material, an array of them, or an object with
   *         `windowMaterials` plus optional extra materials.
   * schedule: { on, off, intensity }
   */
  register(target, schedule = {}) {
    const materials = [];
    const add = (m) => {
      if (m && m.emissive) materials.push(m);
    };

    if (Array.isArray(target)) target.forEach(add);
    else if (target && target.windowMaterials) {
      add(target.windowMaterials);
      target.windowMaterials.forEach?.(add);
    } else add(target);

    const entry = {
      materials,
      on: schedule.on ?? 17.8,
      off: schedule.off ?? 23.4,
      intensity: schedule.intensity ?? 2.2,
      lit: null,
    };
    this.entries.push(entry);
    return entry;
  }

  isLit(entry, hour) {
    const h = wrapHour(hour);
    return entry.on <= entry.off
      ? h >= entry.on && h < entry.off
      : h >= entry.on || h < entry.off;
  }

  /** Apply the schedule; returns how many buildings are lit. */
  update(hour) {
    let litCount = 0;
    for (const entry of this.entries) {
      const lit = this.isLit(entry, hour);
      if (lit !== entry.lit) {
        entry.lit = lit;
        for (const material of entry.materials) {
          material.emissiveIntensity = lit ? entry.intensity : 0;
        }
      }
      if (lit) litCount++;
    }
    return litCount;
  }

  get count() {
    return this.entries.length;
  }
}
