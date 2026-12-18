// Terrain mathematics, shared by the mesh builder, the camera start point and
// anything else that needs to ask "how high is the ground here?".
//
// Everything here runs without Three.js so a plain node process can sample it
// for stats, and so the GPU never has to hear about it: the heightfield is
// baked once into geometry, this module is just the source of truth.

/// Smoothstep with smooth edges at both ends.
function smoothstep(edge0, edge1, x) {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

/// Value noise on an integer lattice, in [0, 1].
function hash2(x, y) {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = (Math.imul(n ^ (n >>> 13), 1274126177)) | 0;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function valueNoise(x, y) {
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
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

/// Fractional Brownian motion, in [0, 1].
function fbm(x, y, octaves) {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  let fx = x;
  let fy = y;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(fx, fy);
    total += amp;
    amp *= 0.5;
    fx *= 2.03;
    fy *= 1.97;
  }
  return sum / total;
}

/// Ridged noise: creases the noise field into ridges by folding it at the
/// halfway mark, which is what gives real mountains their ridge lines.
function ridged(x, y, octaves) {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  let fx = x;
  let fy = y;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise(fx, fy) - 0.5) * 2;
    sum += amp * n * n;
    total += amp;
    amp *= 0.5;
    fx *= 2.07;
    fy *= 1.93;
  }
  return sum / total;
}

/// The mountain: a valley meandering the length of the valley floor, walled by
/// ridged massifs, with three main summits and a soft basin in the south that
/// will hold the village plaza.
export function terrainHeight(x, z) {
  // Valley centre line.
  const cx = 150 * Math.sin(z * 0.0009 + 0.4) + 60 * Math.sin(z * 0.0026 + 1.6);
  const d = Math.abs(x - cx);
  const side = smoothstep(70, 820, d);
  const flank = Math.pow(side, 0.85);

  // Ridged massifs plus a finer detail layer on top of them.
  const rid = ridged(x * 0.0015 + 21.7, z * 0.0015 - 8.3, 5);
  const detail = fbm(x * 0.0075 + 3.1, z * 0.0075 - 6.4, 4) - 0.5;

  let h = 30 + flank * (300 + 340 * rid) + side * detail * 110;

  // The valley floor keeps a shallow cross-section with rolling detail.
  h += (1 - flank) * (16 * (fbm(x * 0.004, z * 0.004, 3) - 0.5) + 5 * fbm(x * 0.0022, z * 0.0022, 2));

  // Three summits, so the skyline has recognizable shapes rather than noise.
  h += summit(x, z, -690, -520, 320, 260);
  h += summit(x, z, 730, -250, 360, 300);
  h += summit(x, z, 240, -1060, 300, 280);
  h += summit(x, z, -260, 1050, 240, 200);

  // The southern basin: flat, wide, the natural home of a village.
  const basin =
    smoothstep(660, 980, z) *
    (1 - smoothstep(1420, 1780, z)) *
    smoothstep(300, 40, Math.abs(x - cx));
  h = mix(h, 58 + 4 * fbm(x * 0.01 + 7.3, z * 0.01 - 2.1, 2), basin);

  // The rim: the far side of the valley climbs into a range that closes the
  // horizon, so the edge of the heightfield never shows against the sky.
  const edge = Math.max(Math.abs(x), Math.abs(z));
  const rimNoise = fbm(x * 0.0012 + 9.1, z * 0.0012 - 3.3, 3);
  const rim = smoothstep(1180 + rimNoise * 420, 2020, edge);
  h += rim * (300 + 320 * rimNoise) * (0.55 + 0.75 * ridged(x * 0.002 + 4.2, z * 0.002 + 8.6, 4));

  return Math.max(h, 24);
}

/// A single cone-shaped mountain, added to whatever is already there.
function summit(x, z, cx, cz, radius, gain) {
  const d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
  const f = Math.exp(-d2 / (radius * radius * 0.34));
  // A little noise on the falloff keeps the cone from reading as a geometric
  // shape from a distance.
  return gain * f * (0.72 + 0.4 * fbm(x * 0.01 + cx, z * 0.01 + cz, 2));
}

function mix(a, b, t) {
  return a * (1 - t) + b * t;
}

/// How wide the detailed heightfield is, in metres. Beyond this the terrain
/// keeps rising into a rim of distant ranges that closes the horizon.
export const TERRAIN_HALF = 2100;