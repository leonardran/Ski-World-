// Ski World — station pads.
//
// A lift station is not dropped onto a 35° slope: the ground under it is cut
// and filled level, with a short blend back into the mountain. This runs on
// the heightfield before the terrain mesh is built, so the mesh, the walking
// player, the cable anchors and the station buildings all agree on the pad.

import { LIFT_LINES, PLATFORMS } from './liftData.js';

function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function sampleH(H, verts, cell, half, x, z) {
  const fx = Math.min(verts - 1.001, Math.max(0, (x + half) / cell));
  const fz = Math.min(verts - 1.001, Math.max(0, (z + half) / cell));
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;
  const a = H[j * verts + i];
  const b = H[j * verts + i + 1];
  const c = H[(j + 1) * verts + i];
  const d = H[(j + 1) * verts + i + 1];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

export function flattenStationPads(H, verts, cell, half) {
  const pads = [];
  for (const line of LIFT_LINES) {
    const ends = line.stations.map((id) => PLATFORMS[id]).filter(Boolean);
    if (ends.length < 2) continue;
    // Every platform gets a level pad, including the mid station of a
    // three-stop chairlift and its summit terminal. The pad follows the
    // line into the neighbouring station and lies on the station's own side
    // of its stop, so the platform, hall and queue all sit on graded ground.
    for (let index = 0; index < ends.length; index++) {
      const p = ends[index];
      const next = index < ends.length - 1 ? ends[index + 1] : ends[index - 1];
      const L = Math.hypot(next.x - p.x, next.z - p.z) || 1;
      const dx = (next.x - p.x) / L;
      const dz = (next.z - p.z) / L;
      pads.push({
        x: p.x + dx * 10,
        z: p.z + dz * 10,
        dx,
        dz,
        along: 24,
        across: 18,
        blend: 12,
      });
    }
  }

  for (const pad of pads) {
    // The pad is cut to the highest ground under the station, so no part of
    // the platform or its buildings can end up under the snow.
    let target = -Infinity;
    for (let a = -1; a <= 1; a++) {
      for (let c = -1; c <= 1; c++) {
        const x = pad.x + pad.dx * pad.along * a - pad.dz * pad.across * c;
        const z = pad.z + pad.dz * pad.along * a + pad.dx * pad.across * c;
        target = Math.max(target, sampleH(H, verts, cell, half, x, z));
      }
    }

    const reach = Math.max(pad.along, pad.across) + pad.blend;
    const i0 = Math.max(0, Math.floor((pad.x - reach + half) / cell));
    const i1 = Math.min(verts - 1, Math.ceil((pad.x + reach + half) / cell));
    const j0 = Math.max(0, Math.floor((pad.z - reach + half) / cell));
    const j1 = Math.min(verts - 1, Math.ceil((pad.z + reach + half) / cell));

    for (let j = j0; j <= j1; j++) {
      const z = -half + j * cell;
      for (let i = i0; i <= i1; i++) {
        const x = -half + i * cell;
        const lx = x - pad.x;
        const lz = z - pad.z;
        const along = Math.abs(lx * pad.dx + lz * pad.dz);
        const across = Math.abs(-lx * pad.dz + lz * pad.dx);
        const dAlong = Math.max(0, along - pad.along);
        const dAcross = Math.max(0, across - pad.across);
        const d = Math.hypot(dAlong, dAcross);
        const w = 1 - smoothstep(0, pad.blend, d);
        if (w <= 0.001) continue;
        const idx = j * verts + i;
        H[idx] += (target - H[idx]) * w;
      }
    }
  }
}
