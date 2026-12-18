// The mountain surface: a heightfield with its own shader, because the weather
// needs more from the ground than a standard material gives.
//
// Three things happen here that a stock material cannot do and weather needs:
//   - height fog, integrated analytically along the view ray, so fog banks pool
//     in the valley and the ridges stand out above them;
//   - a wind-aligned sastrugi grain and snow sparkle that respond to the snow
//     surface the weather has left behind;
//   - drifting cloud shadows, so the whole range darkens and brightens as the
//     broken cloud overhead moves.

import * as THREE from 'three';
import { terrainHeight, TERRAIN_HALF } from './height.js';
import { FOG_BANK_EXTINCTION } from './weather.js';

const VERTEX = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbient;
  uniform vec3 uSnowColor;
  uniform vec3 uRockDark;
  uniform vec3 uRockLight;
  uniform vec3 uFogColor;
  uniform vec3 uFogSun;
  uniform vec3 uCameraPos;
  uniform float uFogExtinction;
  uniform float uFogBank;
  uniform float uFogBase;
  uniform float uFogHeight;
  uniform float uFogBankExtinction;
  uniform float uCloudShadow;
  uniform float uSparkle;
  uniform float uWindStreak;
  uniform float uSnowFresh;
  uniform float uTime;
  uniform vec2 uCloudOffset;
  uniform vec2 uWindDir;

  varying vec3 vWorld;
  varying vec3 vNormal;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amplitude * noise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 view = normalize(uCameraPos - vWorld);
    float slope = normal.y;

    // Where snow cannot sit, bare rock shows through: the steeper the face, the
    // more rock. A little noise breaks up the transition line.
    float rockNoise = fbm(vWorld.xz * 0.006);
    float rockEdge = 0.66 + (rockNoise - 0.5) * 0.16;
    float rock = 1.0 - smoothstep(rockEdge - 0.2, rockEdge, slope);

    // Wind grain: shallow ridges stretched along the wind direction. In a blow
    // the whole surface combs over; on a still day it is almost invisible.
    vec2 wind = normalize(uWindDir + vec2(0.0001, 0.0001));
    vec3 acrossDir = vec3(-wind.y, 0.0, wind.x);
    float along = dot(vWorld.xz, wind);
    float across = dot(vWorld.xz, vec2(-wind.y, wind.x));
    float sastrugi = fbm(vec2(across * 0.11, along * 0.012));

    vec3 snow = uSnowColor * (0.945 + (sastrugi - 0.5) * 0.14 * (0.2 + uWindStreak));

    // The same ridges tilted into the normal, so the light catches their
    // flank instead of only their colour. They fade out with distance, where
    // the heightfield cannot resolve a metre of sastrugi anyway.
    float viewDist = length(uCameraPos - vWorld);
    float detailFade = 1.0 - smoothstep(240.0, 1600.0, viewDist);
    if (detailFade > 0.001) {
      float h0 = fbm(vec2(across * 0.32, along * 0.07));
      float h1 = fbm(vec2((across + 1.4) * 0.32, along * 0.07));
      float slopeRipple = (h0 - h1) * (0.35 + uWindStreak * 0.9);
      vec3 rippled = normalize(normal + acrossDir * slopeRipple * detailFade);
      normal = normalize(mix(normal, rippled, 1.0 - rock));
    }
    // Fresh snow is a touch bluer and brighter than old settled snow.
    snow = mix(snow, snow * vec3(0.97, 0.99, 1.04), uSnowFresh);
    vec3 rockColour = mix(uRockDark, uRockLight, noise(vec2(vWorld.y * 0.02, vWorld.x * 0.008)));
    vec3 albedo = mix(snow, rockColour, rock);

    // Cloud shadows: a slow noise field advected with the wind, broken enough
    // that a partly cloudy sky looks like one.
    float cloudNoise = fbm(vWorld.xz * 0.00042 + uCloudOffset);
    float shadow = 1.0 - uCloudShadow * smoothstep(0.38, 0.72, cloudNoise);

    float ndl = max(dot(normal, uSunDir), 0.0);
    vec3 direct = uSunColor * ndl * shadow;
    // Snow bounces an enormous amount of light; the sky term keeps shaded
    // faces from going black even under a storm cloud.
    vec3 ambient = uAmbient * (0.55 + 0.45 * normal.y);

    vec3 colour = albedo * (direct + ambient);

    // Sparkle: a tight specular glint, broken into individual crystals by
    // high-frequency noise so it flickers as the camera moves.
    vec3 halfway = normalize(uSunDir + view);
    float glint = pow(max(dot(normal, halfway), 0.0), 70.0);
    float sparkleNoise = smoothstep(0.52, 0.98, noise(vWorld.xz * 1.9 + view.xz * 2.0));
    colour += uSunColor * glint * sparkleNoise * uSparkle * shadow * (1.0 - rock);

    // Height fog. The density falls off exponentially with altitude, so a fog
    // bank fills the valley floor and thins out as it climbs. Integrating that
    // along the view ray has a closed form, which is cheap and, unlike scene
    // fog, gives the valley its layered look from above.
    float deltaY = vWorld.y - uCameraPos.y;
    float cameraDensity = exp(-clamp((uCameraPos.y - uFogBase) / uFogHeight, -2.0, 8.0));
    float pointDensity = exp(-clamp((vWorld.y - uFogBase) / uFogHeight, -2.0, 8.0));
    float heightIntegral = abs(deltaY) < 2.0
      ? viewDist * cameraDensity
      : viewDist * uFogHeight / deltaY * (cameraDensity - pointDensity);
    heightIntegral = max(heightIntegral, 0.0);

    float opticalDepth = uFogExtinction * viewDist
      + uFogBank * uFogBankExtinction * heightIntegral;
    float fogAmount = 1.0 - exp(-opticalDepth);

    // Fog glows toward the sun: looking into the sun through a bank is bright
    // and looking away is flat grey.
    float sunScatter = pow(max(dot(-view, uSunDir), 0.0), 5.0);
    vec3 fogColour = mix(uFogColor, uFogSun, sunScatter * 0.6);
    colour = mix(colour, fogColour, clamp(fogAmount, 0.0, 1.0));

    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SEGMENTS = 460;

export class Terrain {
  constructor(scene) {
    const geometry = buildGeometry();
    this.cloudOffset = new THREE.Vector2(0, 0);

    this.uniforms = {
      uSunDir: { value: new THREE.Vector3(0.48, 0.5, 0.49).normalize() },
      uSunColor: { value: new THREE.Color(0xfff3dc) },
      uAmbient: { value: new THREE.Color(0x9cc3e6) },
      uSnowColor: { value: new THREE.Color(0xf2f7ff) },
      uRockDark: { value: new THREE.Color(0x3a3d43) },
      uRockLight: { value: new THREE.Color(0x6b6359) },
      uFogColor: { value: new THREE.Color(0xd9e9f8) },
      uFogSun: { value: new THREE.Color(0xffeed2) },
      uCameraPos: { value: new THREE.Vector3() },
      uFogExtinction: { value: 0.0001 },
      uFogBank: { value: 0 },
      uFogBase: { value: 70 },
      uFogHeight: { value: 170 },
      uFogBankExtinction: { value: FOG_BANK_EXTINCTION },
      uCloudShadow: { value: 0.2 },
      uSparkle: { value: 0.4 },
      uWindStreak: { value: 0.2 },
      uSnowFresh: { value: 0.4 },
      uTime: { value: 0 },
      uCloudOffset: { value: this.cloudOffset },
      uWindDir: { value: new THREE.Vector2(0, 1) },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      fog: false,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'terrain';
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  update(dt, weather, palette, snow, camera, sunDirection) {
    const u = this.uniforms;
    u.uTime.value += dt;
    u.uCameraPos.value.copy(camera.position);
    u.uSunDir.value.copy(sunDirection);
    u.uSunColor.value.copy(palette.sun).multiplyScalar(palette.sunIntensity);
    u.uAmbient.value.copy(palette.ambient).multiplyScalar(palette.ambientIntensity);
    u.uSnowColor.value.copy(palette.snow);
    u.uRockDark.value.copy(palette.rockDark);
    u.uRockLight.value.copy(palette.rockLight);
    u.uFogColor.value.copy(palette.fog);
    u.uFogSun.value.copy(palette.fogSun);

    // The extinction is derived straight from visibility, so the HUD number and
    // the haze the player sees are the same number.
    u.uFogExtinction.value = weather.extinction;
    u.uFogBank.value = Number.isFinite(weather.fogBank) ? weather.fogBank : 0;
    // Fog banks sit on the valley floor; everything above them clears.
    u.uFogBase.value = 70;
    u.uFogHeight.value = 170;
    u.uCloudShadow.value = palette.cloudShadow;
    u.uSparkle.value = palette.sparkle * (0.6 + snow.softness * 0.9) * (1 - snow.wetness * 0.45);
    u.uWindStreak.value = palette.windStreak;
    u.uSnowFresh.value = Math.min(1, snow.freshCm / 22);
    u.uWindDir.value.set(
      Number.isFinite(weather.windX) ? weather.windX : 0,
      Number.isFinite(weather.windZ) ? weather.windZ : 1,
    );

    // Cloud shadows travel with the cloud deck, at cloud speed rather than at
    // the speed of the terrain.
    const windX = Number.isFinite(weather.windX) ? weather.windX : 0;
    const windZ = Number.isFinite(weather.windZ) ? weather.windZ : 0;
    const windSpeed = Number.isFinite(weather.windSpeed) ? weather.windSpeed : 0;
    const drift = dt * windSpeed * 0.00042 * 0.7;
    this.cloudOffset.x += windX * drift;
    this.cloudOffset.y += windZ * drift;
  }
}

/// Builds the heightfield geometry: a regular grid over the terrain's extent,
/// displaced by the shared height function and given normals from its own
/// neighbours.
///
/// The heights are sampled once per vertex and the normals come from the grid
/// itself rather than from four extra height samples, which keeps the build
/// under a second instead of several.
function buildGeometry() {
  const size = TERRAIN_HALF * 2;
  const verticesPerSide = SEGMENTS + 1;
  const spacing = size / SEGMENTS;
  const count = verticesPerSide * verticesPerSide;

  const heights = new Float32Array(count);
  for (let j = 0; j < verticesPerSide; j++) {
    for (let i = 0; i < verticesPerSide; i++) {
      const x = -TERRAIN_HALF + i * spacing;
      const z = -TERRAIN_HALF + j * spacing;
      heights[j * verticesPerSide + i] = terrainHeight(x, z);
    }
  }

  const sample = (i, j) => heights[
    Math.min(Math.max(j, 0), verticesPerSide - 1) * verticesPerSide +
      Math.min(Math.max(i, 0), verticesPerSide - 1)
  ];

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);

  for (let j = 0; j < verticesPerSide; j++) {
    for (let i = 0; i < verticesPerSide; i++) {
      const index = j * verticesPerSide + i;
      const x = -TERRAIN_HALF + i * spacing;
      const z = -TERRAIN_HALF + j * spacing;
      const y = heights[index];

      positions[index * 3] = x;
      positions[index * 3 + 1] = y;
      positions[index * 3 + 2] = z;

      const dx = (sample(i + 1, j) - sample(i - 1, j)) / (2 * spacing);
      const dz = (sample(i, j + 1) - sample(i, j - 1)) / (2 * spacing);
      const length = Math.hypot(-dx, 1, -dz);
      normals[index * 3] = -dx / length;
      normals[index * 3 + 1] = 1 / length;
      normals[index * 3 + 2] = -dz / length;
    }
  }

  const indices = new Uint32Array(SEGMENTS * SEGMENTS * 6);
  let cursor = 0;
  for (let j = 0; j < SEGMENTS; j++) {
    for (let i = 0; i < SEGMENTS; i++) {
      const a = j * verticesPerSide + i;
      const b = a + 1;
      const c = a + verticesPerSide;
      const d = c + 1;
      indices[cursor++] = a;
      indices[cursor++] = c;
      indices[cursor++] = b;
      indices[cursor++] = b;
      indices[cursor++] = c;
      indices[cursor++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}
