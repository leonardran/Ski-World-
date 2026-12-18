// The sky: a dome that carries the gradient, the sun, and the two cloud layers
// that make changing cloud cover readable at a glance.
//
// The dome is an inside-out sphere centred on the camera, drawn first with no
// depth, so it is always the background no matter how far the camera travels.
// Everything in it is computed from the weather: the zenith darkens as cloud
// builds, the horizon haze thickens, the sun dims and its disc smears out, and
// the cloud layer opens and closes with the cover value.

import * as THREE from 'three';

const VERTEX = /* glsl */ `
  varying vec3 vDir;

  void main() {
    vDir = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uHaze;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShade;
  uniform float uCloudCover;
  uniform float uSunStrength;
  uniform float uCloudScale;
  uniform float uTime;
  uniform vec2 uCloudOffset;

  varying vec3 vDir;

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
    vec3 dir = normalize(vDir);
    vec3 sun = normalize(uSunDir);
    float height = clamp(dir.y, -0.3, 1.0);

    // Vertical gradient: pale haze at the horizon into a deeper zenith.
    vec3 sky = mix(uHorizon, uZenith, pow(clamp(height, 0.0, 1.0), 0.55));
    sky = mix(sky, uHaze, (1.0 - smoothstep(0.0, 0.24, max(height, 0.0))) * 0.8);

    float sunAmount = max(dot(dir, sun), 0.0);

    // Cloud plane: project the view ray onto a flat layer overhead. The
    // projection stretches toward the horizon, which is what gives the layer
    // its perspective.
    vec2 uv = dir.xz / max(height, 0.045);
    uv = uv * uCloudScale + uCloudOffset;

    float n = fbm(uv * 0.9);
    n = n * 0.74 + noise(uv * 2.7 + 13.2) * 0.26;

    // A second, larger mask clumps the puffs into banks instead of an even
    // speckle across the whole dome.
    float banks = fbm(uv * 0.34 - uCloudOffset * 0.35 + 4.7);
    n = mix(n, n * banks * 1.7, 0.5);

    float threshold = mix(0.92, -0.35, pow(clamp(uCloudCover, 0.0, 1.0), 0.8));
    float cloud = smoothstep(threshold, threshold + 0.16, n);

    // Light from the sun side: sample the density a little toward the sun so
    // the puffs glow on one edge and shade on the other.
    vec2 sunStep = normalize(sun.xz + vec2(0.0001, 0.0)) * 0.09;
    float nSun = noise((uv + sunStep) * 0.9) * 0.6 + noise((uv + sunStep) * 2.1) * 0.4;
    float lit = clamp(0.45 + (n - nSun) * 3.2 + sunAmount * 0.45, 0.0, 1.0);
    vec3 cloudColor = mix(uCloudShade, uCloudLit, lit);
    cloudColor += uSunColor * pow(sunAmount, 8.0) * 0.5 * (1.0 - cloud * 0.5);

    // Thin high cirrus, stretched along the wind, independent of cover.
    vec2 cirrusUv = vec2(uv.x * 0.35, uv.y * 1.3) * 1.6 + uCloudOffset * 0.4;
    float cirrus = smoothstep(0.55, 0.85, noise(cirrusUv) * 0.65 + noise(cirrusUv * 3.1) * 0.35);
    cirrus *= smoothstep(0.0, 0.15, height) * (0.06 + uCloudCover * 0.32);

    // Clouds do not belong below the horizon line.
    cloud *= smoothstep(-0.02, 0.12, height);

    sky = mix(sky, cloudColor, cloud * 0.96);
    sky = mix(sky, cloudColor, cirrus);

    // Sun disc and glow. The disc disappears behind cloud; the glow keeps
    // lighting the haze, which is what a bright day under thin cloud looks
    // like.
    float disc = smoothstep(0.99982, 0.99994, sunAmount);
    float glow = pow(sunAmount, 220.0) * 0.7 + pow(sunAmount, 18.0) * 0.16;
    sky += uSunColor * (disc * 12.0 + glow) * uSunStrength * (1.0 - cloud * 0.85);
    sky += uSunColor * glow * 0.35 * uSunStrength * cloud;

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Sky {
  constructor(scene) {
    this.sunDirection = new THREE.Vector3(0.48, 0.5, 0.49).normalize();
    this.cloudOffset = new THREE.Vector2(0, 0);

    this.uniforms = {
      uSunDir: { value: this.sunDirection },
      uSunColor: { value: new THREE.Color(0xfff3dc) },
      uZenith: { value: new THREE.Color(0x2e6fb3) },
      uHorizon: { value: new THREE.Color(0xd7e9fa) },
      uHaze: { value: new THREE.Color(0xddebfa) },
      uCloudLit: { value: new THREE.Color(0xffffff) },
      uCloudShade: { value: new THREE.Color(0xa9bed2) },
      uCloudCover: { value: 0.3 },
      uSunStrength: { value: 1 },
      uCloudScale: { value: 0.8 },
      uTime: { value: 0 },
      uCloudOffset: { value: this.cloudOffset },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.BackSide,
      // The dome is a background, but it still gives way to the terrain: it is
      // drawn after the ground and the depth test drops every pixel the ridges
      // already cover, which is most of the lower half of the screen.
      depthTest: true,
      depthWrite: false,
      fog: false,
    });

    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'sky';
    scene.add(this.mesh);
  }

  update(dt, weather, palette, camera) {
    this.mesh.position.copy(camera.position);

    // The cloud deck drifts with the wind. The offset is in cloud-plane units,
    // so the layer visibly streams across the dome in a blow.
    const windX = Number.isFinite(weather.windX) ? weather.windX : 0;
    const windZ = Number.isFinite(weather.windZ) ? weather.windZ : 0;
    const windSpeed = Number.isFinite(weather.windSpeed) ? weather.windSpeed : 0;
    const drift = dt * (0.0012 + windSpeed * 0.0009);
    this.cloudOffset.x += windX * drift;
    this.cloudOffset.y += windZ * drift;

    this.uniforms.uTime.value += dt;
    this.uniforms.uZenith.value.copy(palette.zenith);
    this.uniforms.uHorizon.value.copy(palette.horizon);
    this.uniforms.uHaze.value.copy(palette.fog);
    this.uniforms.uCloudLit.value.copy(palette.cloudLit);
    this.uniforms.uCloudShade.value.copy(palette.cloudShade);
    this.uniforms.uSunColor.value.copy(palette.sun);
    this.uniforms.uCloudCover.value = weather.cloudCover;
    this.uniforms.uSunStrength.value = Math.min(1.15, palette.sunIntensity / 2.2);
  }

  /// The direction the sun's light travels toward the ground — the terrain
  /// shader needs it, and so does anything that wants sun-facing glow.
  get lightDirection() {
    return this.sunDirection;
  }
}
