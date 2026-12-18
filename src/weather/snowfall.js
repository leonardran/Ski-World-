// Snowfall: two layers of falling snow that follow the camera and never run out.
//
// The flakes are drawn on the GPU — each one falls, tumbles and slides downwind
// inside a box around the camera, wrapping around when it leaves. That keeps
// the cost flat no matter how hard it snows; the density is a shader uniform
// and a draw range rather than a change in the particle count, so a blizzard
// can thicken without a hitch.
//
// The effect is made of two layers, because falling snow has two looks at once.
// The field is tens of thousands of small, crisp flakes out to 220 m that give
// the air its depth and its slant in the wind. The near layer is a few thousand
// large, soft flakes inside 36 m: out of focus, drifting past the lens, the ones
// that make you feel you are standing in it. Both are lit from the sun's side of
// the screen, shaded on the other, and smeared along the wind when it blows, so a
// flake reads against bright snow and grey sky alike.

import * as THREE from 'three';

const VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPrecip;
  uniform float uBox;
  uniform float uSize;
  uniform float uSizeMax;
  uniform float uVisibility;
  uniform float uWindSpeed;
  uniform float uSwirl;
  uniform float uFallBase;
  uniform float uFallSpread;
  uniform float uNearFade;
  uniform float uAlpha;
  uniform vec3 uCamera;
  uniform vec3 uDrift;

  attribute vec4 aSeed;
  varying float vAlpha;

  void main() {
    vec3 p = position;

    // Fall. Each flake has its own speed, so the field never falls in step.
    p.y -= uTime * (uFallBase + aSeed.w * uFallSpread);

    // Wander and tumble. Flakes are not raindrops: they drift sideways and
    // swing, and the gustier it is the more they do it.
    float wander = uSwirl * (0.5 + aSeed.z);
    float gusty = 1.0 + uWindSpeed * 0.06;
    p.x += sin(uTime * (0.32 + aSeed.x * 0.5) + aSeed.y * 6.283) * wander * gusty;
    p.z += cos(uTime * (0.28 + aSeed.y * 0.45) + aSeed.x * 6.283) * wander * gusty;

    // Wind. Integrated on the CPU, so a change of direction does not make the
    // whole field jump across the box.
    p.xz += uDrift.xz;

    // Wrap into the box around the camera without ever changing a flake's
    // identity, so the field is seamless as the player moves.
    vec3 rel = mod(p - uCamera + uBox * 0.5, uBox) - uBox * 0.5;
    vec3 world = uCamera + rel;

    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float depth = max(-mvPosition.z, 0.3);
    float rawSize = uSize * (0.55 + aSeed.z * 0.9) * (150.0 / depth);
    // A flake smaller than a pixel is not snow, it is grain: fade it out
    // rather than stacking thousands of one-pixel dots into a static field.
    float sizeFade = smoothstep(0.8, 2.4, rawSize);
    gl_PointSize = clamp(rawSize, 1.0, uSizeMax);

    // Fade at the edge of the box, at the eye, and into the visibility, so
    // flakes never pop in or out of existence.
    float edge = 1.0 - smoothstep(uBox * 0.26, uBox * 0.5, length(rel));
    float near = smoothstep(uNearFade * 0.4, uNearFade, depth);
    float visible = 1.0 - smoothstep(uVisibility * 0.35, uVisibility, depth);
    float twinkle = 0.82 + 0.18 * sin(uTime * (1.6 + aSeed.w * 2.4) + aSeed.x * 31.0);

    // Snow falls in squalls, not evenly: a slow front of heavier air drifts
    // downwind, so the field thickens and thins as it passes.
    float squall = 0.62 + 0.38 * sin(uTime * 0.16 + (world.x + world.z) * 0.0045 + 1.7);

    vAlpha =
      uPrecip * uAlpha * edge * near * visible * sizeFade *
      (0.35 + 0.65 * aSeed.x) * twinkle * squall;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColorLit;
  uniform vec3 uColorShade;
  uniform vec2 uSunScreen;
  uniform vec2 uWindScreen;
  uniform float uStreak;
  uniform float uSoftness;
  uniform float uSunFront;

  varying float vAlpha;

  void main() {
    vec2 offset = gl_PointCoord - 0.5;
    float radius = length(offset);

    // A flake with a bright core, and a soft out-of-focus disc for the ones
    // passing close to the eye.
    float disc = 1.0 - smoothstep(0.33, 0.5, radius);
    float core = 1.0 - smoothstep(0.0, 0.33, radius);
    float shape = mix(core * 0.8 + disc * 0.2, disc * 0.85 + core * 0.15, uSoftness);

    // In a blow, flakes smear along the wind across the screen.
    vec2 wind = normalize(uWindScreen + vec2(0.0001, 0.0));
    float along = dot(offset, wind);
    float across = dot(offset, vec2(-wind.y, wind.x));
    float streak =
      (1.0 - smoothstep(0.04, 0.16, abs(across))) *
      (1.0 - smoothstep(0.34, 0.5, abs(along)));
    shape = mix(shape, streak, uStreak);

    // A flake is a little ball of ice: its sunward side catches the light,
    // and with the sun behind you it is lit from above instead. Looking into
    // the sun through snow, the rim of each flake glows as it scatters.
    vec2 lightDir = normalize(mix(vec2(0.0, 1.0), uSunScreen, uSunFront) + vec2(0.0001, 0.0));
    float lit = smoothstep(-0.26, 0.26, dot(offset, lightDir));
    vec3 colour = mix(uColorShade, uColorLit, lit);
    float rim = smoothstep(0.28, 0.43, radius) * (1.0 - smoothstep(0.43, 0.5, radius));
    colour += uColorLit * rim * uSunFront * 0.7;

    float alpha = shape * vAlpha;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(colour, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/// One layer of snow: a fixed population of flakes and the uniforms that
/// scale them with the weather.
class SnowLayer {
  constructor(scene, config) {
    this.config = config;
    const count = config.count;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * config.box;
      positions[i * 3 + 1] = (Math.random() - 0.5) * config.box;
      positions[i * 3 + 2] = (Math.random() - 0.5) * config.box;

      seeds[i * 4] = Math.random();
      seeds[i * 4 + 1] = Math.random();
      seeds[i * 4 + 2] = Math.random();
      seeds[i * 4 + 3] = Math.random();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

    this.uniforms = {
      uTime: { value: 0 },
      uPrecip: { value: 0 },
      uBox: { value: config.box },
      uSize: { value: config.size },
      uSizeMax: { value: config.maxSize },
      uVisibility: { value: 30000 },
      uWindSpeed: { value: 0 },
      uSwirl: { value: config.swirl },
      uFallBase: { value: config.fall },
      uFallSpread: { value: config.spread },
      uNearFade: { value: config.nearFade },
      uAlpha: { value: config.alpha },
      uCamera: { value: new THREE.Vector3() },
      uDrift: { value: config.drift },
      uColorLit: { value: new THREE.Color(0xffffff) },
      uColorShade: { value: new THREE.Color(0x8899aa) },
      uSunScreen: { value: new THREE.Vector2(0, 1) },
      uWindScreen: { value: new THREE.Vector2(0, -1) },
      uStreak: { value: 0 },
      uSoftness: { value: config.softness },
      uSunFront: { value: 0 },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = config.order;
    this.points.name = config.name;
    scene.add(this.points);
  }

  update(palette, environment) {
    const u = this.uniforms;
    u.uTime.value = environment.time;
    u.uPrecip.value = environment.precip;
    u.uWindSpeed.value = environment.windSpeed;
    u.uVisibility.value = environment.visibility;
    u.uCamera.value.copy(environment.camera.position);
    u.uSunScreen.value.copy(environment.sunScreen);
    u.uWindScreen.value.copy(environment.windScreen);
    u.uSunFront.value = environment.sunFront;
    u.uStreak.value = environment.streak;

    // The snow colours come from the weather palette, so the flakes grey down
    // in a storm with everything else. The shade is deliberately darker and
    // bluer than the lit side, which is what makes a white flake readable
    // against white snow.
    u.uColorLit.value.copy(palette.snow).multiplyScalar(1.15);
    // The dark side is what makes snow show at all against a white mountain:
    // a sunlit flake is a bright speck on the sky and a dark one on the snow.
    u.uColorShade.value.setRGB(
      palette.snow.r * 0.26,
      palette.snow.g * 0.32,
      palette.snow.b * 0.5,
    );

    const visible = environment.count > 0;
    this.points.visible = visible;
    if (visible) this.points.geometry.setDrawRange(0, environment.count);
  }
}

export class Snowfall {
  constructor(scene) {
    this.time = 0;
    this.drift = new THREE.Vector3();
    this.sunScreen = new THREE.Vector2(0, 1);
    this.windScreen = new THREE.Vector2(0, -1);
    this.sunFront = 0;
    this.sunView = new THREE.Vector3();
    this.velocity = new THREE.Vector3();

    // The far field: small, crisp flakes filling the air.
    this.field = new SnowLayer(scene, {
      name: 'snowfall-field',
      count: 54000,
      box: 220,
      size: 1.5,
      maxSize: 18,
      fall: 2.2,
      spread: 3.8,
      swirl: 1.4,
      nearFade: 10,
      alpha: 0.68,
      softness: 0,
      order: 20,
      drift: this.drift,
    });

    // The near layer: fewer, much larger flakes out of focus around the eye.
    this.near = new SnowLayer(scene, {
      name: 'snowfall-near',
      count: 5200,
      box: 28,
      size: 1,
      maxSize: 15,
      fall: 1.4,
      spread: 2.6,
      swirl: 1,
      nearFade: 1.8,
      alpha: 0.45,
      softness: 0.6,
      order: 21,
      drift: this.drift,
    });

    // One object reused every frame, so the loop never allocates.
    this.environment = {
      time: 0,
      precip: 0,
      windSpeed: 0,
      visibility: 0,
      sunFront: 0,
      streak: 0,
      count: 0,
      camera: null,
      sunScreen: this.sunScreen,
      windScreen: this.windScreen,
    };
  }

  update(dt, weather, palette, camera, sunDirection) {
    this.time += dt;

    // Wind carries the whole field downwind; integrating it here rather than in
    // the shader means a change of wind direction does not teleport the flakes.
    const windX = Number.isFinite(weather.windX) ? weather.windX : 0;
    const windZ = Number.isFinite(weather.windZ) ? weather.windZ : 0;
    const windSpeed = Number.isFinite(weather.windSpeed) ? weather.windSpeed : 0;
    const speed = windSpeed * 0.85;
    this.drift.x += windX * speed * dt;
    this.drift.z += windZ * speed * dt;

    const precip = Math.min(1, Math.max(0, weather.precip || 0) * 1.15);
    // Below this there is snow in the air but nothing worth drawing. A few
    // hundred near flakes at trace density are not snow, they are a white
    // veil over the whole mountain, so the layers stop here.
    const snowing = precip > 0.06;

    // Screen-space directions, so flakes are lit from the sun's side of the
    // view and smear along the wind as it appears on screen.
    this.sunView.copy(sunDirection).transformDirection(camera.matrixWorldInverse);
    this.sunScreen.set(this.sunView.x, this.sunView.y);
    if (this.sunScreen.lengthSq() < 1e-4) this.sunScreen.set(0, 1);
    this.sunScreen.normalize();
    this.sunFront = THREE.MathUtils.clamp(-this.sunView.z * 2.2, 0, 1);

    this.velocity.set(windX * windSpeed, -3.0, windZ * windSpeed);
    this.velocity.transformDirection(camera.matrixWorldInverse);
    this.windScreen.set(this.velocity.x, this.velocity.y);
    if (this.windScreen.lengthSq() < 1e-4) this.windScreen.set(0, -1);
    this.windScreen.normalize();

    const streak = THREE.MathUtils.clamp((windSpeed - 6) / 18, 0, 1);

    const environment = this.environment;
    environment.time = this.time;
    environment.precip = snowing ? precip : 0;
    environment.windSpeed = windSpeed;
    environment.visibility = Math.max(45, weather.visibilityNow || 30000);
    environment.sunFront = this.sunFront;
    environment.camera = camera;

    // Density follows the snowfall: a few flakes in a light shower, the whole
    // population in a blizzard, and none at all in the clear.
    environment.streak = streak * 0.95;
    environment.count = snowing
      ? Math.floor(this.field.config.count * (0.28 + 0.72 * precip))
      : 0;
    this.field.update(palette, environment);

    // Near flakes stay round: they are out of focus, and a blur does not
    // streak along the wind the way a distant flake does.
    environment.streak = streak * 0.18;
    environment.count = snowing
      ? Math.floor(this.near.config.count * (0.18 + 0.82 * precip))
      : 0;
    this.near.update(palette, environment);
  }
}
