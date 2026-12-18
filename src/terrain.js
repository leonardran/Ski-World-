// Ski World — terrain generation, runs and height sampling
import * as THREE from '../vendor/three.module.js';

export const WORLD_SIZE = 3200;
export const SEGMENTS = 512;
export const VERTS = SEGMENTS + 1;
export const CELL = WORLD_SIZE / SEGMENTS;
export const HALF = WORLD_SIZE / 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------------ */
/* Noise                                                               */
/* ------------------------------------------------------------------ */

function hash2(x, y) {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, y) {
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
  const ab = a + (b - a) * u;
  const cd = c + (d - c) * u;
  return ab + (cd - ab) * v;
}

function fbm(x, y, oct = 5) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise(x * freq, y * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function ridged(x, y, oct = 4) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(vnoise(x * freq + 31.4, y * freq - 17.2) * 2 - 1);
    sum += amp * n * n;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return sum / norm;
}

function gauss(x, z, cx, cz, rx, rz) {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.exp(-(dx * dx + dz * dz));
}

/* ------------------------------------------------------------------ */
/* The mountain                                                        */
/* ------------------------------------------------------------------ */

export function baseHeight(x, z) {
  const nz = z / HALF;

  // broad north-high / south-low massif
  let h = 420 + 260 * smoothstep(1.0, -1.0, nz);

  // summits and shoulders
  h += 520 * gauss(x, z, -140, -1050, 700, 560);
  h += 300 * gauss(x, z, 820, -760, 430, 380);
  h += 240 * gauss(x, z, -950, -560, 500, 640);
  h += 120 * gauss(x, z, 260, -760, 300, 420);

  // jagged ridges, stronger up high
  const r = ridged(x * 0.0013 + 13.1, z * 0.0013 - 7.7, 4);
  h += (r - 0.35) * 150 * smoothstep(0.2, -0.7, nz);

  // rolling detail
  h += (fbm(x * 0.0045, z * 0.0045, 4) - 0.5) * 60;
  h += (fbm(x * 0.021, z * 0.021, 3) - 0.5) * 10;

  // bowls and gullies
  h -= 130 * gauss(x, z, 430, -320, 330, 380);
  h -= 100 * gauss(x, z, -620, -190, 240, 300);

  // valley floor
  const v = gauss(x, z, -60, 1070, 760, 420);
  h = lerp(h, 336, v * 0.95);

  // frozen lake basin
  const l = gauss(x, z, -430, 1150, 300, 230);
  h = lerp(h, 320, l * 0.97);

  // village pad
  const p = gauss(x, z, 210, 1000, 250, 210);
  h = lerp(h, 338, p * 0.92);

  return h;
}

/* ------------------------------------------------------------------ */
/* Runs                                                                */
/* ------------------------------------------------------------------ */

export const RUNS = [
  {
    id: 'gipfel', name: 'Gipfelabfahrt', diff: 'black', color: '#181b21', width: 24, groomed: false,
    pts: [[-90, -980], [-30, -840], [10, -650], [40, -450], [70, -250], [110, -40], [150, 180], [180, 420], [195, 700], [200, 940]],
  },
  {
    id: 'panorama', name: 'Panorama', diff: 'blue', color: '#2f6fd0', width: 38, groomed: true,
    pts: [[-40, -930], [160, -850], [360, -760], [560, -620], [700, -440], [760, -220], [700, 0], [560, 220], [400, 430], [300, 640], [260, 840], [235, 975]],
  },
  {
    id: 'nordhang', name: 'Nordhang', diff: 'red', color: '#cf3b2e', width: 28, groomed: true,
    pts: [[720, -760], [700, -560], [650, -360], [570, -160], [480, 40], [420, 260], [380, 500], [330, 720], [280, 900], [240, 1000]],
  },
  {
    id: 'graben', name: 'Graben', diff: 'black', color: '#181b21', width: 22, groomed: false,
    pts: [[-220, -940], [-380, -800], [-520, -620], [-600, -420], [-650, -200], [-680, 40], [-650, 280], [-560, 520], [-420, 740], [-280, 900], [-120, 1010]],
  },
  {
    id: 'sonnenhang', name: 'Sonnenhang', diff: 'blue', color: '#2f6fd0', width: 32, groomed: true,
    pts: [[-60, -240], [80, -120], [220, 20], [340, 180], [400, 380], [380, 580], [300, 780], [245, 950]],
  },
  {
    id: 'waldweg', name: 'Waldweg', diff: 'green', color: '#2f9e52', width: 34, groomed: true,
    pts: [[-40, -200], [-200, -80], [-380, 60], [-500, 240], [-540, 420], [-470, 600], [-330, 760], [-140, 900], [60, 1000], [205, 1040]],
  },
  {
    id: 'talabfahrt', name: 'Talabfahrt', diff: 'blue', color: '#2f6fd0', width: 46, groomed: true,
    pts: [[60, 60], [130, 260], [180, 460], [205, 660], [210, 860], [210, 1010]],
  },
];

/* ------------------------------------------------------------------ */
/* Tileable detail textures                                            */
/* ------------------------------------------------------------------ */

function tileNoise(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const wrap = (n) => ((n % period) + period) % period;
  const a = hash2(wrap(xi) + seed, wrap(yi) - seed);
  const b = hash2(wrap(xi + 1) + seed, wrap(yi) - seed);
  const c = hash2(wrap(xi) + seed, wrap(yi + 1) - seed);
  const d = hash2(wrap(xi + 1) + seed, wrap(yi + 1) - seed);
  const ab = a + (b - a) * u;
  const cd = c + (d - c) * u;
  return ab + (cd - ab) * v;
}

function tileFbm(x, y, basePeriod, oct, seed) {
  let amp = 0.5, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * tileNoise(x * freq, y * freq, basePeriod * freq, seed + i * 7);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function makeDetailTextures(size = 256) {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * 8;
      const v = y / size * 8;
      heights[y * size + x] = tileFbm(u, v, 8, 4, 11);
    }
  }
  const nCanvas = document.createElement('canvas');
  nCanvas.width = nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const strength = 0.55;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size, xr = (x + 1) % size;
      const yl = (y - 1 + size) % size, yr = (y + 1) % size;
      const dx = heights[y * size + xr] - heights[y * size + xl];
      const dy = heights[yr * size + x] - heights[yl * size + x];
      let nx = -dx * strength, ny = -dy * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const p = (y * size + x) * 4;
      nImg.data[p] = (nx * 0.5 + 0.5) * 255;
      nImg.data[p + 1] = (ny * 0.5 + 0.5) * 255;
      nImg.data[p + 2] = (nz * 0.5 + 0.5) * 255;
      nImg.data[p + 3] = 255;
      const rough = 150 + heights[y * size + x] * 70;
      rImg.data[p] = rough;
      rImg.data[p + 1] = rough;
      rImg.data[p + 2] = rough;
      rImg.data[p + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalTex = new THREE.CanvasTexture(nCanvas);
  normalTex.wrapS = normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.repeat.set(190, 190);
  normalTex.anisotropy = 4;

  const roughTex = new THREE.CanvasTexture(rCanvas);
  roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(190, 190);
  roughTex.anisotropy = 4;

  return { normalTex, roughTex };
}

/* ------------------------------------------------------------------ */
/* Terrain                                                             */
/* ------------------------------------------------------------------ */

export class Terrain {
  constructor() {
    this.heights = new Float32Array(VERTS * VERTS);
    this.piste = new Float32Array(VERTS * VERTS);
    this.runs = RUNS.map((r) => ({ ...r, samples: [], length: 0, drop: 0, grad: 0 }));
    this.mesh = null;
    this._v = new THREE.Vector3();
  }

  build() {
    this._generateBase();
    this._carveRuns();
    if (this.padFlattener) this.padFlattener(this.heights, VERTS, CELL, HALF);
    this._buildMesh();
  }

  _generateBase() {
    const H = this.heights;
    for (let j = 0; j < VERTS; j++) {
      const z = -HALF + j * CELL;
      for (let i = 0; i < VERTS; i++) {
        const x = -HALF + i * CELL;
        H[j * VERTS + i] = baseHeight(x, z);
      }
    }
  }

  _carveRuns() {
    const H = this.heights;
    const P = this.piste;
    const accW = new Float32Array(VERTS * VERTS);
    const accH = new Float32Array(VERTS * VERTS);
    const shoulder = 26;

    for (const run of this.runs) {
      const curve = new THREE.CatmullRomCurve3(
        run.pts.map((p) => new THREE.Vector3(p[0], 0, p[1])),
        false,
        'catmullrom',
        0.5
      );
      const length = curve.getLength();
      const count = Math.max(4, Math.round(length / 7));
      const pts = curve.getSpacedPoints(count);
      let elev = pts.map((p) => baseHeight(p.x, p.z));

      // soften the longitudinal profile
      for (let pass = 0; pass < 7; pass++) {
        const next = elev.slice();
        for (let i = 1; i < elev.length - 1; i++) {
          next[i] = (elev[i - 1] + elev[i] * 2 + elev[i + 1]) * 0.25;
        }
        elev = next;
      }
      // pistes always descend
      for (let i = 1; i < elev.length; i++) {
        const minDrop = 0.12;
        const maxDrop = 6.0;
        if (elev[i] > elev[i - 1] - minDrop) elev[i] = elev[i - 1] - minDrop;
        if (elev[i] < elev[i - 1] - maxDrop) elev[i] = elev[i - 1] - maxDrop;
      }

      run.samples = pts.map((p, i) => [p.x, p.z, elev[i]]);
      run.length = length;
      run.drop = elev[0] - elev[elev.length - 1];
      run.grad = run.drop / Math.max(1, length);

      accW.fill(0);
      accH.fill(0);
      const R = run.width * 0.5 + shoulder;

      for (let s = 0; s < pts.length; s++) {
        const cx = pts[s].x;
        const cz = pts[s].z;
        const target = elev[s];
        const i0 = Math.max(0, Math.floor((cx - R + HALF) / CELL));
        const i1 = Math.min(VERTS - 1, Math.ceil((cx + R + HALF) / CELL));
        const j0 = Math.max(0, Math.floor((cz - R + HALF) / CELL));
        const j1 = Math.min(VERTS - 1, Math.ceil((cz + R + HALF) / CELL));
        for (let j = j0; j <= j1; j++) {
          const z = -HALF + j * CELL;
          const dz = z - cz;
          for (let i = i0; i <= i1; i++) {
            const x = -HALF + i * CELL;
            const dx = x - cx;
            const d = Math.sqrt(dx * dx + dz * dz);
            if (d > R) continue;
            const t = smoothstep(R, run.width * 0.5, d);
            if (t <= 0.001) continue;
            const idx = j * VERTS + i;
            accW[idx] += t;
            accH[idx] += target * t;
          }
        }
      }

      for (let j = 0; j < VERTS; j++) {
        for (let i = 0; i < VERTS; i++) {
          const idx = j * VERTS + i;
          if (accW[idx] < 0.01) continue;
          const w = Math.min(1, accW[idx] / 6) * 0.97;
          H[idx] = lerp(H[idx], accH[idx] / accW[idx], w);
          P[idx] = Math.max(P[idx], Math.min(1, accW[idx] / 6));
        }
      }
    }
  }

  heightAt(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, SEGMENTS - 0.0001);
    const fz = clamp((z + HALF) / CELL, 0, SEGMENTS - 0.0001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const H = this.heights;
    const h00 = H[j * VERTS + i];
    const h10 = H[j * VERTS + i + 1];
    const h01 = H[(j + 1) * VERTS + i];
    const h11 = H[(j + 1) * VERTS + i + 1];
    const a = h00 + (h10 - h00) * tx;
    const b = h01 + (h11 - h01) * tx;
    return a + (b - a) * tz;
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 1.4;
    const hL = this.heightAt(x - e, z);
    const hR = this.heightAt(x + e, z);
    const hD = this.heightAt(x, z - e);
    const hU = this.heightAt(x, z + e);
    return out.set(hL - hR, 2 * e, hD - hU).normalize();
  }

  pisteAt(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, SEGMENTS - 0.0001);
    const fz = clamp((z + HALF) / CELL, 0, SEGMENTS - 0.0001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const P = this.piste;
    const p00 = P[j * VERTS + i];
    const p10 = P[j * VERTS + i + 1];
    const p01 = P[(j + 1) * VERTS + i];
    const p11 = P[(j + 1) * VERTS + i + 1];
    const a = p00 + (p10 - p00) * tx;
    const b = p01 + (p11 - p01) * tx;
    return a + (b - a) * tz;
  }

  slopeAt(x, z) {
    const n = this.normalAt(x, z, this._v);
    return Math.acos(clamp(n.y, -1, 1));
  }

  runInfoAt(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const run of this.runs) {
      const s = run.samples;
      for (let k = 0; k < s.length; k += 2) {
        const dx = x - s[k][0];
        const dz = z - s[k][1];
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = run;
        }
      }
    }
    if (!best) return null;
    const dist = Math.sqrt(bestD);
    return dist < best.width * 0.5 + 12 ? { run: best, dist } : null;
  }

  _buildMesh() {
    const { normalTex, roughTex } = makeDetailTextures(256);
    const geo = new THREE.BufferGeometry();
    const count = VERTS * VERTS;
    const pos = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);

    for (let j = 0; j < VERTS; j++) {
      const z = -HALF + j * CELL;
      for (let i = 0; i < VERTS; i++) {
        const x = -HALF + i * CELL;
        const k = j * VERTS + i;
        pos[k * 3] = x;
        pos[k * 3 + 1] = this.heights[k];
        pos[k * 3 + 2] = z;
        uv[k * 2] = i / SEGMENTS;
        uv[k * 2 + 1] = j / SEGMENTS;
      }
    }

    const indices = new Uint32Array(SEGMENTS * SEGMENTS * 6);
    let ptr = 0;
    for (let j = 0; j < SEGMENTS; j++) {
      for (let i = 0; i < SEGMENTS; i++) {
        const a = j * VERTS + i;
        const b = a + 1;
        const c = a + VERTS;
        const d = c + 1;
        indices[ptr++] = a; indices[ptr++] = c; indices[ptr++] = b;
        indices[ptr++] = b; indices[ptr++] = c; indices[ptr++] = d;
      }
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();

    const normals = geo.attributes.normal.array;
    const colors = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      const ny = normals[k * 3 + 1];
      const h = this.heights[k];
      const x = pos[k * 3];
      const z = pos[k * 3 + 2];
      const steep = smoothstep(0.80, 0.55, ny);
      const alt = 0.72 + 0.28 * smoothstep(680, 1020, h);
      const rockAmt = clamp(steep * alt, 0, 1);
      const grain = 0.94 + 0.06 * fbm(x * 0.06 + 4.1, z * 0.06 - 2.7, 3);
      const snowR = 0.93 * grain;
      const snowG = 0.955 * grain;
      const snowB = 0.995 * grain;
      const rockR = 0.30 * grain;
      const rockG = 0.285 * grain;
      const rockB = 0.27 * grain;
      colors[k * 3] = snowR + (rockR - snowR) * rockAmt;
      colors[k * 3 + 1] = snowG + (rockG - snowG) * rockAmt;
      colors[k * 3 + 2] = snowB + (rockB - snowB) * rockAmt;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughnessMap: roughTex,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.name = 'terrain';
    this.mesh = mesh;
    return mesh;
  }
}
