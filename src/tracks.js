// Ski World — the marks skis leave in the snow.
//
// Every grounded ski leaves a track, and what kind of track depends on how the
// ski is being ridden and over what:
//
//   carve  the edges are biting and the ski is bending through a turn: two
//          thin, crisp lines that trace the arc the skis cut.
//   skid   the skis are flat and sliding (braking, drifting): wider, darker,
//          scraped marks dragged along the direction of travel.
//   plow   deep powder: a broad compacted trough pushed up behind the skier,
//          and a plume of loose snow thrown into the air.
//
// Tracks are written into pooled ribbon buffers, one pool per kind. A segment
// records its birth time when the ski passes over it; the GPU fades it with
// age, so a track sits at full strength for well over a minute and then slowly
// sinks back into the snow. Nothing is rebuilt or recoloured on the CPU per
// frame: the fade is one uniform.
//
// The system only needs a heightfield to stamp onto, and — when the snow
// simulation is in play — something that can answer "how deep is the snow
// here?". Without it, a cheap fallback marks the groomed pistes shallow and
// the open mountain deep, so tracks and plumes behave from the first run.

import * as THREE from '../vendor/three.module.js';

const LIFT = 0.06;          // metres a mark floats above the snow surface
const HOLD = 80;            // seconds a mark stays at full strength
const FADE = 80;            // seconds it then takes to fade away completely

const SKI_TIP = 0.78;       // skier root → ski tip, along the heading
const SKI_HALF_GAP = 0.15;  // half the ski stance

// One style per kind of mark. `alpha` is the strength of a fresh mark: carves
// press a firm groove, skids scrape the snow darker, plows throw a soft wide
// trough. The colour is compressed snow, only a little darker than the drift
// around it, and the sun and sky light it like the rest of the slope.
const STYLES = {
  carve: { color: 0xb6c6d6, alpha: 0.66, cap: 12000 },
  skid: { color: 0x92a5b8, alpha: 0.84, cap: 7000 },
  plow: { color: 0xafc0d0, alpha: 0.58, cap: 6000 },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------ */
/* One pool of mark quads                                              */
/* ------------------------------------------------------------------ */

class MarkLayer {
  constructor(scene, style, uTime, heightAt) {
    this.cap = style.cap;
    this.heightAt = heightAt;

    const verts = this.cap * 4;
    this.pos = new Float32Array(verts * 3);
    this.birth = new Float32Array(verts).fill(-1e6);
    this.normals = new Float32Array(verts * 3);

    const colors = new Float32Array(verts * 4);
    const c = new THREE.Color(style.color); // converted to the working space
    for (let i = 0; i < verts; i++) {
      colors[i * 4] = c.r;
      colors[i * 4 + 1] = c.g;
      colors[i * 4 + 2] = c.b;
      colors[i * 4 + 3] = style.alpha;
    }

    // Static index: every quad is (back-left, back-right, front-right,
    // front-left); consecutive quads share an edge, forming a seamless ribbon.
    // The winding matches the terrain mesh's, so the faces look up.
    const index = new Uint32Array(this.cap * 6);
    for (let i = 0; i < this.cap; i++) {
      const v = i * 4;
      const o = i * 6;
      index[o] = v;
      index[o + 1] = v + 3;
      index[o + 2] = v + 1;
      index[o + 3] = v + 1;
      index[o + 4] = v + 3;
      index[o + 5] = v + 2;
    }

    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.birthAttr = new THREE.BufferAttribute(this.birth, 1).setUsage(THREE.DynamicDrawUsage);
    this.normalAttr = new THREE.BufferAttribute(this.normals, 3).setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('normal', this.normalAttr);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    geo.setAttribute('aBirth', this.birthAttr);
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.setDrawRange(0, 0);
    this.geo = geo;

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92, // pressed snow: matte, no glint to wash the groove out
      metalness: 0,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    mat.fog = true;

    // Age the marks away in the shader: a birth stamp per segment, one clock.
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTrackTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aBirth;
          uniform float uTrackTime;
          varying float vTrackFade;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vTrackFade = 1.0 - smoothstep(${HOLD.toFixed(1)}, ${(HOLD + FADE).toFixed(1)}, uTrackTime - aBirth);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying float vTrackFade;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          diffuseColor.a *= vTrackFade;
          if (diffuseColor.a < 0.012) discard;`
        );
    };

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.name = 'tracks';

    this.count = 0; // number of quads written (saturates at cap)
    this.head = 0;  // ring cursor

    scene.add(this.mesh);
  }

  // Stamp one quad between the previous cross-section (a,b) and the current
  // one (c,d), each corner on the snow surface, with one surface normal for
  // each cross-section so the light runs smoothly along the ribbon.
  quad(ax, az, bx, bz, cx, cz, dx, dz, nbx, nby, nbz, nfx, nfy, nfz, now) {
    const slot = this.head;
    this.head = (this.head + 1) % this.cap;
    if (this.count < this.cap) this.count++;

    const v = slot * 4;
    const p = this.pos;
    const h = this.heightAt;

    const xs = [ax, bx, cx, dx];
    const zs = [az, bz, cz, dz];
    for (let i = 0; i < 4; i++) {
      const k = (v + i) * 3;
      p[k] = xs[i];
      p[k + 1] = h(xs[i], zs[i]) + LIFT;
      p[k + 2] = zs[i];
      this.birth[v + i] = now;
    }

    // Back corners take the normal of the previous cross-section, front corners
    // the new one: both quads at a joint share it, so no facet seam shows.
    this.normals[v * 3] = nbx;
    this.normals[v * 3 + 1] = nby;
    this.normals[v * 3 + 2] = nbz;
    this.normals[(v + 3) * 3] = nbx;
    this.normals[(v + 3) * 3 + 1] = nby;
    this.normals[(v + 3) * 3 + 2] = nbz;
    this.normals[(v + 1) * 3] = nfx;
    this.normals[(v + 1) * 3 + 1] = nfy;
    this.normals[(v + 1) * 3 + 2] = nfz;
    this.normals[(v + 2) * 3] = nfx;
    this.normals[(v + 2) * 3 + 1] = nfy;
    this.normals[(v + 2) * 3 + 2] = nfz;

    this.posAttr.addUpdateRange(v * 3, 12);
    this.posAttr.needsUpdate = true;
    this.normalAttr.addUpdateRange(v * 3, 12);
    this.normalAttr.needsUpdate = true;
    this.birthAttr.addUpdateRange(v, 4);
    this.birthAttr.needsUpdate = true;

    this.geo.setDrawRange(0, this.count * 6);
    return true;
  }
}

/* ------------------------------------------------------------------ */
/* Powder plume                                                        */
/* ------------------------------------------------------------------ */

const PLUME_VERT = `
attribute float aSize;
attribute float aAlpha;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // Fade puffs that drift right up to the camera, and keep any single one
  // from ballooning over the screen.
  float near = smoothstep(1.0, 3.4, -mv.z);
  vAlpha = aAlpha * near;
  float size = aSize * (150.0 / max(1.0, -mv.z));
  gl_PointSize = min(size, 72.0);
  gl_Position = projectionMatrix * mv;
}
`;

const PLUME_FRAG = `
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.1, d) * vAlpha;
  if (a < 0.01) discard;
  // Bright where it catches the sun, cool at the rim where it turns away:
  // reads as thrown snow even against a white slope.
  vec3 col = mix(vec3(0.99, 0.995, 1.0), vec3(0.72, 0.78, 0.89), smoothstep(0.16, 0.5, d));
  gl_FragColor = vec4(col, a);
}
`;

class Plume {
  constructor(scene) {
    this.count = 900;
    this.pos = new Float32Array(this.count * 3);
    this.vel = new Float32Array(this.count * 3);
    this.life = new Float32Array(this.count);
    this.maxLife = new Float32Array(this.count);
    this.size = new Float32Array(this.count);
    this.alpha = new Float32Array(this.count);
    this.cursor = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    geo.setDrawRange(0, 0);
    this.geo = geo;

    const mat = new THREE.ShaderMaterial({
      vertexShader: PLUME_VERT,
      fragmentShader: PLUME_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 6;
    points.name = 'powder-plume';
    scene.add(points);
  }

  emit(x, y, z, vx, vy, vz, size) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.maxLife[i] = 0.8 + Math.random() * 0.8;
    this.life[i] = this.maxLife[i];
    this.size[i] = size;
  }

  update(dt) {
    let alive = 0;
    const p = this.pos, v = this.vel, life = this.life, size = this.size, alpha = this.alpha;
    const drag = Math.exp(-2.2 * dt);
    for (let i = 0; i < this.count; i++) {
      if (life[i] <= 0) {
        alpha[i] = 0;
        continue;
      }
      life[i] -= dt;
      if (life[i] <= 0) {
        alpha[i] = 0;
        continue;
      }
      v[i * 3] *= drag;
      v[i * 3 + 2] *= drag;
      v[i * 3 + 1] -= 6 * dt;
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
      const f = life[i] / this.maxLife[i];
      alpha[i] = f * f * 0.5; // soft puffs that thin out from the top
      size[i] *= 1 + 1.4 * dt;
      alive++;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.setDrawRange(0, alive > 0 ? this.count : 0);
  }
}

/* ------------------------------------------------------------------ */
/* The track system                                                    */
/* ------------------------------------------------------------------ */

export class SkiTracks {
  /**
   * @param {THREE.Scene} scene
   * @param {object} options
   * @param {{heightAt(x,z):number, pisteAt?(x,z):number}} options.terrain
   *        the heightfield the marks are stamped onto.
   * @param {{sample(x,z):{depth:number, type?:string}}} [options.snow]
   *        optional snow simulation; its loose-snow depth decides where a
   *        skier plows and throws a plume.
   */
  constructor(scene, { terrain, snow = null } = {}) {
    this.terrain = terrain;
    this.snow = snow || null;
    this.time = 0;
    this.uTime = { value: 0 };

    const heightAt = terrain && terrain.heightAt ? (x, z) => terrain.heightAt(x, z) : () => 0;
    this._heightAt = heightAt;

    this.layers = {
      carve: new MarkLayer(scene, STYLES.carve, this.uTime, heightAt),
      skid: new MarkLayer(scene, STYLES.skid, this.uTime, heightAt),
      plow: new MarkLayer(scene, STYLES.plow, this.uTime, heightAt),
    };
    this.plume = new Plume(scene);

    // Ribbon cross-sections, one per ski, and one for the plowed trough.
    this._ski = [
      { type: null, lx: 0, lz: 0, rx: 0, rz: 0, has: false },
      { type: null, lx: 0, lz: 0, rx: 0, rz: 0, has: false },
    ];
    this._plow = { lx: 0, lz: 0, rx: 0, rz: 0, has: false };
    this._plumeAcc = 0;
  }

  /** Total quads written; saturates at the pool capacity. */
  get markCount() {
    return this.layers.carve.count + this.layers.skid.count + this.layers.plow.count;
  }

  /**
   * Loose-snow depth at a point. Prefers the live snow simulation; falls back
   * to the groomed pistes being shallow corduroy and the open mountain powder.
   */
  surfaceAt(x, z) {
    if (this.snow) {
      const s = this.snow.sample(x, z);
      return { depth: s.depth, type: s.type || '' };
    }
    const p = this.terrain && this.terrain.pisteAt ? this.terrain.pisteAt(x, z) : 0;
    const groomed = smoothstep(0.3, 0.52, p);
    // Wide, slow drifts: some bowls hold a metre, wind-scoured ribs far less.
    const drift = 0.5 + 0.5 * Math.sin(x * 0.012 + Math.sin(z * 0.016) * 1.9);
    const depth = (0.3 + 0.75 * drift) * (1 - groomed) + 0.06 * groomed;
    return { depth, type: depth > 0.3 ? 'powder' : 'groomed' };
  }

  // The skier samples the surface under its skis each frame; use that when
  // the snow simulation is in play, so tracks and plowing react to the
  // live snow rather than a second reading of the same point.
  snowUnderSkier(skier) {
    const s = skier && skier.snowState;
    if (s && typeof s.depth === 'number') return { depth: s.depth, type: s.type || '' };
    return this.surfaceAt(skier.pos.x, skier.pos.z);
  }

  /** The snow normal under a ski, smoothed so light runs along the ribbon. */
  _normalAt(x, z) {
    const h = this._heightAt;
    const e = 0.8;
    let nx = h(x - e, z) - h(x + e, z);
    let nz = h(x, z - e) - h(x, z + e);
    const ny = 2 * e;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    nz /= len;
    return { x: nx, y: ny / len, z: nz };
  }

  /** Keep a ribbon from bridging a teleport (restart, camera jump…). */
  _ribbon(state, layer, tipX, tipZ, ax, az, halfW, step, now) {
    const lx = tipX - ax * halfW;
    const lz = tipZ - az * halfW;
    const rx = tipX + ax * halfW;
    const rz = tipZ + az * halfW;
    const n = this._normalAt(tipX, tipZ);

    if (!state.has) {
      state.lx = lx;
      state.lz = lz;
      state.rx = rx;
      state.rz = rz;
      state.nx = n.x;
      state.ny = n.y;
      state.nz = n.z;
      state.has = true;
      return;
    }

    const mx = (state.lx + state.rx) * 0.5;
    const mz = (state.lz + state.rz) * 0.5;
    const d = Math.hypot(tipX - mx, tipZ - mz);
    if (d > 4) {
      // Teleported: start a fresh ribbon rather than drawing a long streak.
      state.lx = lx;
      state.lz = lz;
      state.rx = rx;
      state.rz = rz;
      state.nx = n.x;
      state.ny = n.y;
      state.nz = n.z;
      return;
    }
    if (d < step) return;

    layer.quad(
      state.lx,
      state.lz,
      state.rx,
      state.rz,
      rx,
      rz,
      lx,
      lz,
      state.nx,
      state.ny,
      state.nz,
      n.x,
      n.y,
      n.z,
      now
    );
    state.lx = lx;
    state.lz = lz;
    state.rx = rx;
    state.rz = rz;
    state.nx = n.x;
    state.ny = n.y;
    state.nz = n.z;
  }

  /** Throw loose powder up behind the skis while plowing. */
  _emitPlume(dt, skier, surf, speed, skidding, fx, fz, rx, rz) {
    const depth01 = clamp((surf.depth - 0.28) / 0.6, 0, 1);
    const speed01 = clamp(speed / 9, 0, 1.15);
    const strength = depth01 * speed01 * (skidding ? 1.35 : 1);
    if (strength < 0.04) return;

    this._plumeAcc += dt * (30 + 150 * strength);
    const pos = skier.pos;
    while (this._plumeAcc >= 1) {
      this._plumeAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      const back = 0.35 + Math.random() * 0.55;
      const out = 0.4 + Math.random() * 1.7;
      const x = pos.x - fx * back + rx * side * (SKI_HALF_GAP + Math.random() * 0.3);
      const z = pos.z - fz * back + rz * side * (SKI_HALF_GAP + Math.random() * 0.3);
      const y = pos.y + 0.06 + Math.random() * 0.12;
      this.plume.emit(
        x,
        y,
        z,
        skier.vel.x * 0.15 + rx * side * out - fx * (1.2 + Math.random() * 2.4),
        1.5 + Math.random() * 2.4 + speed * 0.05,
        skier.vel.z * 0.15 + rz * side * out - fz * (1.2 + Math.random() * 2.4),
        0.9 + Math.random() * 1.5 + strength * 0.5
      );
    }
  }

  /**
   * Stamp whatever the skier left behind this frame, and age every mark.
   * @param {number} dt seconds
   * @param {object} skier the live skier: pos, heading, vel, lean, brakeAmt,
   *        vLateral, grounded, crashed.
   */
  update(dt, skier) {
    this.time += dt;
    this.uTime.value = this.time;

    const pos = skier && skier.pos;
    const speed = pos ? Math.hypot(skier.vel.x, skier.vel.z) : 0;
    const riding = pos && skier.grounded && !skier.crashed && speed > 0.4;

    if (!riding) {
      for (const s of this._ski) s.has = false;
      this._plow.has = false;
      this._plumeAcc = 0;
      this.plume.update(dt);
      return;
    }

    const h = skier.heading;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const rx = Math.cos(h); // ski frame right, for this heading
    const rz = -Math.sin(h);

    const surf = this.snowUnderSkier(skier);
    const deep = surf.depth > 0.28;

    const slip = Math.atan2(Math.abs(skier.vLateral || 0), Math.max(1, speed));
    const skidding = (skier.brakeAmt || 0) > 0.3 || slip > 0.34;

    if (deep) {
      // Deep snow: both skis plow one broad trough, and the snow flies.
      this._ski[0].has = false;
      this._ski[1].has = false;
      const halfW = 0.24 + Math.min(0.15, (surf.depth - 0.28) * 0.22) + Math.random() * 0.04;
      this._ribbon(
        this._plow,
        this.layers.plow,
        pos.x + fx * 0.3,
        pos.z + fz * 0.3,
        rx,
        rz,
        halfW,
        0.55,
        this.time
      );
      this._emitPlume(dt, skier, surf, speed, skidding, fx, fz, rx, rz);
    } else {
      this._plow.has = false;
      this._plumeAcc = 0;

      // Flat skis sliding scrape a skid; set edges carve clean lines.
      const type = skidding ? 'skid' : 'carve';
      const layer = this.layers[type];
      const step = type === 'skid' ? 0.28 : 0.34;

      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1;
        const state = this._ski[i];
        if (state.type !== type) {
          state.type = type;
          state.has = false; // widths differ, so start a fresh ribbon
        }
        const tipX = pos.x + fx * SKI_TIP + rx * side * SKI_HALF_GAP;
        const tipZ = pos.z + fz * SKI_TIP + rz * side * SKI_HALF_GAP;
        const halfW = type === 'skid' ? 0.11 + Math.random() * 0.05 : 0.055;
        this._ribbon(state, layer, tipX, tipZ, rx, rz, halfW, step, this.time);
      }
    }

    this.plume.update(dt);
  }
}
