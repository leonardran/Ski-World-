// Dynamic snow: powder, groomers, ice and slush.
//
// A snowpack grid covers the mountain. Each cell carries three things:
//   depth : metres of loose snow lying on the surface   (0 .. 1.3)
//   ice   : how hard, wind-packed or refrozen it is     (0 .. 1)
//   wet   : free water in the snow — slush              (0 .. 1)
// and a static base class taken from the terrain: a groomed piste, an
// off-piste powder slope, a wind-scoured ice shoulder, or the warm slushy
// valley floor.
//
// Time of day and the weather move those values around. Overnight the surface
// refreezes; a snowfall buries the pistes in powder; a mild afternoon turns the
// same snow to slush; the grooming fleet works the pistes at 03:00. The result
// is read every frame by the skier's physics and by the terrain shader, so the
// same run handles differently at 08:00, at 14:00, and after a storm.
//
// The module is renderer-agnostic apart from `patch(material)`, which injects
// the snow colour/roughness into the terrain shader.

import * as THREE from '../vendor/three.module.js';
import { HALF, WORLD_SIZE, clamp, smoothstep, lerp } from './terrain.js';

export const SNOW_LABELS = {
  powder: 'Powder',
  groomed: 'Groomed piste',
  ice: 'Ice',
  slush: 'Slush',
};

export const SNOW_COLORS = {
  powder: '#f5fbff',
  groomed: '#a9d0f0',
  ice: '#7fa9c9',
  slush: '#9a8f81',
};

// Static base classes.
const GROOMED = 0;
const POWDER = 1;
const ICE = 2;
const SLUSH = 3;

const GRID = 192;                  // snow cells per side (≈16.7 m at 3200 m)
const DEPTH_MAX = 1.3;
const HOURS_PER_SECOND = 24 / 300; // one day every five minutes
const GROOM_HOUR = 3;

// Weather phases used when nothing else feeds the snow model. The weather
// system (once wired in) can replace this by passing an object with
// temperature / snowRate / windSpeed and calling `follow(weather)`.
const PHASES = {
  clear: {
    name: 'Clear skies',
    detail: 'Cold, dry air is keeping the surface crisp.',
    offset: -2,
    snow: 0,
  },
  snow: {
    name: 'Snowfall',
    detail: 'Fresh powder is burying the pistes.',
    offset: -3,
    snow: 1,
  },
  thaw: {
    name: 'Mild thaw',
    detail: 'Above freezing — the snow is going soft and wet.',
    offset: 6,
    snow: 0,
  },
  freeze: {
    name: 'Hard freeze',
    detail: 'Wind and cold are packing the surface to boilerplate.',
    offset: -8,
    snow: 0,
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SnowField {
  constructor(terrain, { hour = 8, weather = null } = {}) {
    this.terrain = terrain;
    this.n = GRID;
    this.cell = WORLD_SIZE / (this.n - 1);
    this.minX = -HALF;
    this.minZ = -HALF;
    this.time = 0;
    this.hour = hour;
    this.day = 1;
    this.temperature = -8;
    this.weatherFeed = weather; // optional external weather source

    const N = this.n;
    this.base = new Uint8Array(N * N);
    this.depth = new Float32Array(N * N);
    this.ice = new Float32Array(N * N);
    this.wet = new Float32Array(N * N);
    this.alt = new Float32Array(N * N);
    this.warm = new Float32Array(N * N);   // local temperature offset
    this.texData = new Uint8Array(N * N * 4);

    this.texture = new THREE.DataTexture(
      this.texData, N, N, THREE.RGBAFormat, THREE.UnsignedByteType
    );
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.wrapS = this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
    this._texClock = 0;

    this._setPhase('clear');
    this._classifyBase();
    this._seed();
    this._writeTexture();
    this._lastHour = this.hour;
  }

  /* ------------------------------------------------------------- base ---- */

  _classifyBase() {
    const t = this.terrain;
    const N = this.n;
    const nrm = new THREE.Vector3();
    const sun = new THREE.Vector3(-0.52, 0.46, 0.62).normalize(); // south-west sun

    for (let j = 0; j < N; j++) {
      const z = this.minZ + j * this.cell;
      for (let i = 0; i < N; i++) {
        const x = this.minX + i * this.cell;
        const k = j * N + i;
        const h = t.heightAt(x, z);
        t.normalAt(x, z, nrm);
        const piste = t.pisteAt(x, z);

        this.alt[k] = h;

        let base;
        if (piste > 0.45) base = GROOMED;
        else if (h < 372) base = SLUSH;                       // warm valley floor
        else if (nrm.y < 0.74 && h > 690) base = ICE;         // scoured, steep faces
        else base = POWDER;
        this.base[k] = base;

        // Local warmth: altitude lapse (about 0.65 °C per 100 m), plus a
        // sun-facing bonus and a cold north-face penalty. Low and south-facing
        // is warm; high and shaded stays cold.
        const aspect = nrm.x * sun.x + nrm.z * sun.z;
        this.warm[k] = (820 - h) * 0.0065 + aspect * 2.2;
      }
    }
  }

  _seed() {
    const N = this.n;
    const rand = mulberry32(20261210);
    for (let k = 0; k < N * N; k++) {
      const b = this.base[k];
      let depth = 0;
      let ice = 0;
      let wet = 0;
      if (b === GROOMED) {
        depth = 0.055;
        ice = 0.03;
      } else if (b === POWDER) {
        depth = 0.55 + rand() * 0.35;
        ice = 0.0;
      } else if (b === ICE) {
        depth = 0.14;
        ice = 0.72 + rand() * 0.24;
      } else {
        depth = 0.3;
        wet = 0.58 + rand() * 0.17;
      }
      this.depth[k] = depth;
      this.ice[k] = ice;
      this.wet[k] = wet;
    }
  }

  /* ---------------------------------------------------------- weather ---- */

  _setPhase(phase) {
    const p = PHASES[phase] || PHASES.clear;
    this.weather = {
      ...p,
      phase,
      timer: phase === 'clear' ? 45 + Math.random() * 30
        : phase === 'snow' ? 35 + Math.random() * 30
        : 40 + Math.random() * 25,
    };
  }

  _advanceWeather(dt) {
    this.weather.timer -= dt;
    if (this.weather.timer <= 0) {
      const roll = Math.random();
      let phase;
      if (roll < 0.42) phase = 'clear';
      else if (roll < 0.68) phase = 'snow';
      else if (roll < 0.86) phase = 'thaw';
      else phase = 'freeze';
      this._setPhase(phase);
    }
  }

  /// Wire an external weather system in: anything with a temperature in °C,
  /// a snowRate in cm/h and (optionally) windSpeed. The snow model then drops
  /// its own weather cycle and follows the mountain's real weather.
  follow(weather) {
    this.weatherFeed = weather;
  }

  _weatherState() {
    const w = this.weatherFeed;
    if (w) {
      const snowRate = w.snowRate ?? 0;
      const temp = w.temperature ?? -6;
      return {
        phase: snowRate > 0.25 ? 'snow' : temp > 0.5 ? 'thaw' : temp < -9 ? 'freeze' : 'clear',
        name: snowRate > 0.25 ? 'Snowfall' : temp > 0.5 ? 'Mild' : 'Clear and cold',
        detail: snowRate > 0.25
          ? 'Fresh snow is falling on the mountain.'
          : temp > 0.5
            ? 'Above freezing — the surface is going soft and wet.'
            : 'Cold, dry air over the snowpack.',
        offset: 0,
        snow: snowRate > 0.25 ? clamp(snowRate / 2.7, 0, 1) : 0,
        temp,
      };
    }
    return {
      phase: this.weather.phase,
      name: this.weather.name,
      detail: this.weather.detail,
      offset: this.weather.offset,
      snow: this.weather.snow,
      temp: null,
    };
  }

  /* --------------------------------------------------------- evolution ---- */

  update(dt) {
    if (dt <= 0) return;
    this.time += dt;

    // Clock: the snow report's day advances faster than real time.
    const prevHour = this.hour;
    this.hour += dt * HOURS_PER_SECOND;
    if (this.hour >= 24) {
      this.hour -= 24;
      this.day += 1;
    }
    if (prevHour < GROOM_HOUR && this.hour >= GROOM_HOUR) this._groomPistes();

    if (!this.weatherFeed) this._advanceWeather(dt);
    const wx = this._weatherState();

    const diurnal = -8 + 10 * Math.sin(((this.hour - 9) / 24) * Math.PI * 2);
    this.temperature = diurnal + wx.offset;

    this._evolve(dt, this.temperature, wx.snow);

    this._texClock += dt;
    if (this._texClock >= 0.18) {
      this._texClock = 0;
      this._writeTexture();
      this.texture.needsUpdate = true;
    }
  }

  _groomPistes() {
    const N = this.n;
    for (let k = 0; k < N * N; k++) {
      if (this.base[k] !== GROOMED) continue;
      this.depth[k] = 0.05;
      this.ice[k] = 0.03;
      this.wet[k] = 0;
    }
  }

  /// A piste machine smoothing the surface under its blade and tiller. The
  /// groomed cells inside `radius` are reset to fresh corduroy, so a pass after
  /// a snowfall turns the buried powder back into a groomed run.
  groomAt(x, z, radius = 7) {
    const N = this.n;
    const r = radius / this.cell;
    const cx = (x - this.minX) / this.cell;
    const cz = (z - this.minZ) / this.cell;
    const i0 = Math.max(0, Math.floor(cx - r));
    const i1 = Math.min(N - 1, Math.ceil(cx + r));
    const j0 = Math.max(0, Math.floor(cz - r));
    const j1 = Math.min(N - 1, Math.ceil(cz + r));

    for (let j = j0; j <= j1; j++) {
      const dz = j - cz;
      for (let i = i0; i <= i1; i++) {
        const dx = i - cx;
        const d = Math.hypot(dx, dz);
        if (d > r) continue;
        const k = j * N + i;
        if (this.base[k] !== GROOMED) continue;
        const w = 1 - smoothstep(r * 0.55, r, d);
        if (w <= 0) continue;
        this.depth[k] = lerp(this.depth[k], 0.05, w);
        this.ice[k] = lerp(this.ice[k], 0.03, w);
        this.wet[k] = lerp(this.wet[k], 0, w);
      }
    }
  }

  _evolve(dt, baseTemp, snowfall) {
    const N = this.n;
    const snowRate = snowfall * 0.0055; // m/s while snowing (game-time accelerated)

    for (let k = 0; k < N * N; k++) {
      let d = this.depth[k];
      let ice = this.ice[k];
      let wet = this.wet[k];
      const localWarm = this.warm[k];
      const T = baseTemp + localWarm;

      if (snowRate > 0) {
        // Falling snow buries whatever is underneath: powder wins over ice
        // and slush for as long as it keeps coming.
        d += snowRate * dt;
        wet = Math.max(0, wet - 0.35 * dt);
        ice = Math.max(0, ice - 0.09 * dt);
      }

      // Sun-facing snow warms first; shaded faces stay crisp through a thaw.
      const sun = clamp(0.3 + localWarm / 5, 0.1, 1.6);

      if (T > 1.2) {
        // Melt: the snowpack loses depth and what remains turns wet. Only the
        // warm, sun-facing slopes really go through it.
        const melt = Math.min(d, (T - 1.2) * 0.0012 * dt);
        d -= melt;
        wet += (0.008 + 0.0016 * T) * sun * dt;
        if (T > 2 && d > 0.25) ice = Math.max(0, ice - 0.02 * T * sun * dt);
      } else if (T > 0 && wet > 0.05) {
        // A little water still drains away above freezing even when cold.
        wet = Math.max(0, wet - 0.008 * dt);
      } else {
        wet = Math.max(0, wet - 0.06 * dt);
      }

      // Refreeze: it is wet snow that sets hard into a crust, not dry cold
      // powder. The scoured ice shoulder is always icy.
      if (T < -1) {
        const refreeze = clamp(-T / 10, 0, 1);
        ice = clamp(
          ice + (this.base[k] === ICE ? 0.014 : 0) * refreeze * dt + wet * 0.12 * dt,
          0,
          1
        );
      }

      // The wind scours steep faces: snow blows off, ice gets polished.
      if (this.base[k] === ICE && T < 0 && d > 0.05) {
        d = Math.max(0.04, d - 0.006 * dt);
      }

      // Corduroy is only corduroy while it lasts: on a groomed piste, skier
      // traffic and sun polish the loose snow down quickly.
      if (this.base[k] === GROOMED && T > 1.2 && d > 0.08 && d < 0.2) {
        d = Math.max(0.08, d - 0.004 * dt);
      }

      this.depth[k] = clamp(d, 0, DEPTH_MAX);
      this.ice[k] = clamp(ice, 0, 1);
      this.wet[k] = clamp(wet, 0, 1);
    }
  }

  /* ----------------------------------------------------------- sampling ---- */

  _fieldAt(field, x, z) {
    const gx = clamp((x - this.minX) / this.cell, 0, this.n - 1.001);
    const gz = clamp((z - this.minZ) / this.cell, 0, this.n - 1.001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const N = this.n;
    const a = field[j * N + i];
    const b = field[j * N + i + 1];
    const c = field[(j + 1) * N + i];
    const dd = field[(j + 1) * N + i + 1];
    const top = a + (b - a) * fx;
    const bot = c + (dd - c) * fx;
    return top + (bot - top) * fz;
  }

  /// The surface under a point: its class, its layers, and the handling
  /// numbers the skier's physics uses (edge grip, friction, aerodynamic drag).
  sample(x, z) {
    const inGrid = x >= this.minX && z >= this.minZ && x <= -this.minX && z <= -this.minZ;
    const i = clamp(Math.round((x - this.minX) / this.cell), 0, this.n - 1);
    const j = clamp(Math.round((z - this.minZ) / this.cell), 0, this.n - 1);

    const depth = inGrid ? this._fieldAt(this.depth, x, z) : 0.65;
    const ice = inGrid ? this._fieldAt(this.ice, x, z) : 0;
    const wet = inGrid ? this._fieldAt(this.wet, x, z) : 0;

    // The piste map is the authority on where the groomer has been.
    const piste = this.terrain.pisteAt(x, z);

    let type;
    if (wet > 0.58) type = 'slush';
    else if (ice > 0.58) type = 'ice';
    else if (depth > 0.3) type = 'powder';
    else type = 'groomed';

    let friction, grip, drag;
    if (type === 'groomed') {
      friction = 0.05;
      grip = 8.5;
      drag = 0.0044;
    } else if (type === 'powder') {
      const deep = clamp((depth - 0.3) / 0.8, 0, 1);
      friction = 0.12 + deep * 0.06;
      grip = 4.3 - deep * 1.3;
      drag = 0.0064 + deep * 0.0024;
    } else if (type === 'ice') {
      const hard = clamp((ice - 0.58) / 0.42, 0, 1);
      friction = 0.016 - hard * 0.006;
      grip = 1.8 - hard * 0.6;
      drag = 0.0036;
    } else {
      const wetness = clamp((wet - 0.58) / 0.42, 0, 1);
      friction = 0.16 + wetness * 0.06;
      grip = 5.2 - wetness * 1.2;
      drag = 0.0084 + wetness * 0.0024;
    }

    // Loose powder at the edge of the piste drags even when the piste map is
    // authoritative — a drifted-in run is still slow at its margins.
    const offPiste = 1 - clamp(piste * 1.6, 0, 1);
    if (offPiste > 0.2 && depth > 0.2) {
      friction += depth * 0.04 * offPiste;
      drag += depth * 0.0006 * offPiste;
    }

    return { type, label: SNOW_LABELS[type], depth, ice, wet, friction, grip, drag, piste };
  }

  get clockLabel() {
    const h = Math.floor(this.hour);
    const m = Math.floor((this.hour - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  /// Short line for the HUD: the weather driving the snow.
  get weatherLabel() {
    return this._weatherState().name;
  }

  get weatherDetail() {
    return this._weatherState().detail;
  }

  get temperatureLabel() {
    return `${Math.round(this.temperature)}°`;
  }

  /* ---------------------------------------------------------- rendering ---- */

  _writeTexture() {
    const N = this.n;
    const data = this.texData;
    for (let k = 0; k < N * N; k++) {
      const o = k * 4;
      data[o] = Math.round(clamp(this.depth[k] / DEPTH_MAX, 0, 1) * 255);
      data[o + 1] = Math.round(clamp(this.ice[k], 0, 1) * 255);
      data[o + 2] = Math.round(clamp(this.wet[k], 0, 1) * 255);
      data[o + 3] = 255;
    }
  }

  /// Inject the surface look into the terrain material: powder white, groomed
  /// corduroy, blue-grey ice with a sheen, and dirty slush. Rocks keep the
  /// terrain's own vertex colours.
  patch(material) {
    const uniforms = {
      uSnowTex: { value: this.texture },
      uSnowOrigin: { value: new THREE.Vector2(-HALF, -HALF) },
      uSnowInv: { value: new THREE.Vector2(1 / WORLD_SIZE, 1 / WORLD_SIZE) },
    };
    this.uniforms = uniforms;

    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec2 vSnowXZ;
           varying vec3 vSnowWP;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec3 snowWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
           vSnowXZ = snowWP.xz;
           vSnowWP = snowWP;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform sampler2D uSnowTex;
           uniform vec2 uSnowOrigin;
           uniform vec2 uSnowInv;
           varying vec2 vSnowXZ;
           varying vec3 vSnowWP;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec4 snowTexel = texture2D( uSnowTex, ( vSnowXZ - uSnowOrigin ) * uSnowInv );
           float snowD = snowTexel.r * 1.3;
           float snowI = snowTexel.g;
           float snowW = snowTexel.b;

           // Only tint where the terrain is actually snow: rock keeps its own
           // colour.
           float snowLum = dot( diffuseColor.rgb, vec3( 0.3333 ) );
           float snowMask = smoothstep( 0.42, 0.68, snowLum );

           float fPow = smoothstep( 0.27, 0.42, snowD ) * ( 1.0 - smoothstep( 0.42, 0.62, snowW ) );
           float fIce = smoothstep( 0.5, 0.68, snowI ) * ( 1.0 - fPow );
           float fSlu = smoothstep( 0.42, 0.62, snowW ) * ( 1.0 - fIce );
           float fGro = max( 0.0, 1.0 - fPow - fIce - fSlu );

           // Corduroy: fine lines running across the fall line.
           vec2 fallDir = normalize( vNormal.xz + vec2( 0.0001 ) );
           vec2 acrossDir = vec2( -fallDir.y, fallDir.x );
           float cordU = dot( vSnowWP.xz, acrossDir ) * 2.6;
           float cord = 0.935 + 0.065 * sin( cordU * 3.14159 );

           vec3 snowTint = fPow * vec3( 1.08, 1.075, 1.07 )
                         + fGro * ( vec3( 0.82, 0.9, 0.99 ) * cord )
                         + fIce * vec3( 0.62, 0.75, 0.92 )
                         + fSlu * vec3( 0.52, 0.5, 0.45 );

           // Deep powder reads brighter, soft and almost luminous.
           snowTint *= mix( vec3( 1.0 ), vec3( 1.1, 1.1, 1.11 ), fPow * smoothstep( 0.35, 1.1, snowD ) );

           diffuseColor.rgb *= mix( vec3( 1.0 ), snowTint, snowMask );`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           // Ice is glassy, slush is rough, corduroy a touch slicker than the
           // surrounding snow.
           roughnessFactor = mix( roughnessFactor, 0.34, fIce * snowMask );
           roughnessFactor = mix( roughnessFactor, 0.88, fSlu * snowMask );
           roughnessFactor = mix( roughnessFactor, 0.7, fGro * snowMask );
           roughnessFactor = mix( roughnessFactor, 0.97, fPow * snowMask );`
        );
    };

    material.customProgramCacheKey = () => 'snowfield-v1';
    material.needsUpdate = true;
  }
}
