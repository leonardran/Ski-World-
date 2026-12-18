// Weather to colour: turns the live weather numbers into the palette every
// shader reads. Keeping this in one place is what makes the whole scene change
// feel coherent — the sky, the cloud sprites, the haze and the snow all agree
// on what "stormy" looks like because they are looking at the same numbers.

import * as THREE from 'three';

const smoothstep = (e0, e1, x) => {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
};

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/// The three palettes the mountain blends between: a clear alpine day, a grey
/// overcast lid, and a snowstorm.
const CLEAR = {
  zenith: 0x2e6fb3,
  horizon: 0xd7e9fa,
  haze: 0xddebfa,
  cloudLit: 0xffffff,
  cloudShade: 0xa9bed2,
  sun: 0xfff3dc,
  ambient: 0x9cc3e6,
  fog: 0xd9e9f8,
  fogSun: 0xffeed2,
  rockDark: 0x3a3d43,
  rockLight: 0x6b6359,
  snow: 0xf2f7ff,
};

const OVERCAST = {
  zenith: 0x5d6f81,
  horizon: 0x9cadbc,
  haze: 0x98a7b6,
  cloudLit: 0xaebbc7,
  cloudShade: 0x74818f,
  sun: 0xd5dfe9,
  ambient: 0x9dacba,
  fog: 0x9dabb9,
  fogSun: 0xaeb8c1,
  rockDark: 0x35383d,
  rockLight: 0x5c564d,
  snow: 0xe8eef6,
};

const STORM = {
  zenith: 0x3d4d5c,
  horizon: 0x687786,
  haze: 0x72818f,
  cloudLit: 0x8896a4,
  cloudShade: 0x525d69,
  sun: 0xa2b0be,
  ambient: 0x6e7d8c,
  fog: 0x7b8997,
  fogSun: 0x8c969f,
  rockDark: 0x2c2f34,
  rockLight: 0x49443e,
  snow: 0xd6dfe9,
};

const COLOUR_KEYS = [
  'zenith',
  'horizon',
  'haze',
  'cloudLit',
  'cloudShade',
  'sun',
  'ambient',
  'fog',
  'fogSun',
  'rockDark',
  'rockLight',
  'snow',
];

/// A palette with empty colours, ready to be filled in place each frame.
export function makePalette() {
  const palette = {
    sunIntensity: 0,
    ambientIntensity: 0,
    cloudShadow: 0,
    sparkle: 0,
    windStreak: 0,
  };
  for (const key of COLOUR_KEYS) palette[key] = new THREE.Color();
  return palette;
}

// The palette tables hold plain hex values; the blend happens through real
// colours, so each is created once and shared.
const colourCache = new Map();
function tableColour(table, key) {
  let entry = colourCache.get(table);
  if (!entry) {
    entry = new Map();
    colourCache.set(table, entry);
  }
  let colour = entry.get(key);
  if (!colour) {
    colour = new THREE.Color(table[key]);
    entry.set(key, colour);
  }
  return colour;
}

const scratch = makePalette();

/// Blends the three palettes by cloud, snowfall and fog and writes the result
/// into `out`, so the frame loop can call this without allocating.
export function computePalette(w, out = scratch) {
  const cover = clamp(w.cloudCover ?? 0, 0, 1);
  const precip = clamp(w.precipitation ?? w.precip ?? 0, 0, 1);
  const fog = clamp(w.fogBank ?? 0, 0, 1);

  const overcast = smoothstep(0.1, 0.8, cover);
  const storm = clamp(smoothstep(0.18, 0.8, precip) * 0.9 + fog * 0.2, 0, 1);

  for (const key of COLOUR_KEYS) {
    out[key]
      .copy(tableColour(CLEAR, key))
      .lerp(tableColour(OVERCAST, key), overcast)
      .lerp(tableColour(STORM, key), storm);
  }

  // Sunshine: full strength in the clear, flattened under overcast, nearly gone
  // in a storm, and dimmed by a fog bank even when the sky above it is blue.
  out.sunIntensity =
    2.55 * (1 - overcast * 0.72) * (1 - storm * 0.66) * (1 - fog * 0.28);
  // Ambient light stays comparatively strong under cloud — snow under a grey
  // lid is flat, not dark.
  out.ambientIntensity = 0.95 + overcast * 0.3 + fog * 0.1;

  // Broken cloud makes the strongest shadows; a solid lid or a clear sky makes
  // none at all.
  out.cloudShadow = 0.34 * Math.sin(Math.PI * cover) * (1 - storm * 0.6);
  out.sparkle = (0.08 + 0.5 * (1 - overcast)) * (1 - precip * 0.75);
  out.windStreak = clamp(w.windSpeed ?? 0, 0, 24) / 16;

  return out;
}