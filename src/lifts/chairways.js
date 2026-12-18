// Ski World — the chairlift alignment and its three stations.
//
// A chairlift is one straight haul rope over a valley base, a mid station and
// a summit terminal. Chairs run up one side of the towers, round the summit
// bullwheel, back down the other side and round the valley bullwheel. The
// cable drops away from each station to the towers, sags a little between
// them and always clears the snow. The stations are built here rather than by
// the gondola station builder because a chairlift's loading line is open to
// the snow, the mid station is a light pass-through platform, and the summit
// terminal sits on the crown above its bullwheel.

import * as THREE from '../../vendor/three.module.js';
import { PLATFORMS } from './liftData.js';
import { makeSignTexture } from './signs.js';

export const CHAIR_CONSTANTS = {
  CABLE_ABOVE_GROUND: 4.2,
  LIFT_OFFSET: 4.2,
  TURN_RADIUS: 4.2,
  TOWER_SPAN: 82,
  TOWER_CLEARANCE: 9.4,
};

const C = CHAIR_CONSTANTS;

const timber = new THREE.MeshStandardMaterial({ color: 0x4b3a2c, roughness: 0.85 });
const timberLight = new THREE.MeshStandardMaterial({ color: 0x6d523c, roughness: 0.85 });
const roofMat = new THREE.MeshStandardMaterial({ color: 0xe8edf1, roughness: 0.8 });
const steel = new THREE.MeshStandardMaterial({ color: 0x3a4149, roughness: 0.5, metalness: 0.6 });
const deckMat = new THREE.MeshStandardMaterial({ color: 0xb6a48d, roughness: 0.9 });
const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f8, roughness: 0.75 });
const railMat = new THREE.MeshStandardMaterial({ color: 0x2b3138, roughness: 0.5, metalness: 0.5 });
const glassMat = new THREE.MeshStandardMaterial({
  color: 0xb9d9ea, transparent: true, opacity: 0.3, roughness: 0.08,
  metalness: 0.3, depthWrite: false, side: THREE.DoubleSide,
});

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function mergePoints(points) {
  const segLen = [];
  for (let i = 0; i < points.length; i++) {
    const nx = points[(i + 1) % points.length];
    segLen.push(Math.hypot(nx.x - points[i].x, nx.z - points[i].z));
  }
  const totalLength = segLen.reduce((s, v) => s + v, 0);
  const loop = {
    points,
    segLen,
    totalLength,
    sample(s) {
      let x = ((s % totalLength) + totalLength) % totalLength;
      let i = 0;
      while (i < segLen.length - 1 && x > segLen[i]) {
        x -= segLen[i];
        i++;
      }
      const t = segLen[i] > 0 ? x / segLen[i] : 0;
      const p0 = points[i];
      const p1 = points[(i + 1) % points.length];
      const pos = new THREE.Vector3(
        p0.x + (p1.x - p0.x) * t,
        p0.y + (p1.y - p0.y) * t,
        p0.z + (p1.z - p0.z) * t
      );
      const tangent = new THREE.Vector3(p1.x - p0.x, 0, p1.z - p0.z);
      if (tangent.lengthSq() < 1e-8) tangent.set(1, 0, 0);
      tangent.normalize();
      return { pos, tangent };
    },
  };
  return loop;
}

function distanceAlong(points, target) {
  let best = 0;
  let bestD = Infinity;
  let acc = 0;
  for (let i = 0; i < points.length; i++) {
    const d = points[i].distanceToSquared(target);
    if (d < bestD) {
      bestD = d;
      best = acc;
    }
    const nx = points[(i + 1) % points.length];
    acc += Math.hypot(nx.x - points[i].x, nx.z - points[i].z);
  }
  return best;
}

function clearOfPiste(terrain, dir, a, t, span, L) {
  const options = [t];
  for (const off of [6, -6, 12, -12, 18, -18]) {
    const tt = t + off;
    if (tt < 4 || tt > L - 4) continue;
    options.push(tt);
  }
  let best = t;
  let bestScore = Infinity;
  for (const tt of options) {
    const x = a.x + dir.x * tt;
    const z = a.z + dir.z * tt;
    const score = terrain.pisteAt(x, z) + Math.abs(tt - t) / Math.max(span, 1);
    if (score < bestScore) {
      bestScore = score;
      best = tt;
    }
  }
  return best;
}

export function makeChairway(line, terrain) {
  const platforms = line.stations.map((id) => PLATFORMS[id]);
  const a = platforms[0];
  const b = platforms[platforms.length - 1];
  const L = Math.hypot(b.x - a.x, b.z - a.z);
  const dir = new THREE.Vector3((b.x - a.x) / L, 0, (b.z - a.z) / L);
  const perp = new THREE.Vector3(-dir.z, 0, dir.x);
  // The chairs stop at each platform itself: the terminal bullwheel is under
  // the station roof, the loading gate is on the deck, and the summit
  // terminal sits at the crown rather than above it.
  const stopAt = platforms.map((p, i) => {
    let t;
    if (i === 0) t = 0;
    else if (i === platforms.length - 1) t = L;
    else t = (p.x - a.x) * dir.x + (p.z - a.z) * dir.z;
    return t;
  });
  stopAt.sort((u, v) => u - v);

  const stops = platforms
    .map((p, i) => ({ platform: p, t: stopAt[i] }))
    .sort((u, v) => u.t - v.t);

  for (const st of stops) {
    st.x = a.x + dir.x * st.t;
    st.z = a.z + dir.z * st.t;
    st.base = terrain.heightAt(st.x, st.z);
    st.cableY = st.base + C.CABLE_ABOVE_GROUND;
  }

  // Towers between the stops, with enough headroom for a chair to swing.
  const towers = [];
  const supports = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const t0 = stops[i].t;
    const t1 = stops[i + 1].t;
    const span = t1 - t0;
    supports.push({ t: t0, y: stops[i].cableY });
    const slots = Math.max(1, Math.round(span / C.TOWER_SPAN));
    for (let k = 1; k < slots; k++) {
      const t = clearOfPiste(terrain, dir, a, t0 + (span * k) / slots, span, L);
      const x = a.x + dir.x * t;
      const z = a.z + dir.z * t;
      const base = terrain.heightAt(x, z);
      const top = base + C.TOWER_CLEARANCE;
      towers.push({ t, x, z, base, top });
      supports.push({ t, y: top });
    }
    supports.push({ t: t1, y: stops[i + 1].cableY });
  }

  function profile(t) {
    if (t <= supports[0].t) return supports[0].y;
    const last = supports[supports.length - 1];
    if (t >= last.t) return last.y;
    let i = 0;
    while (i < supports.length - 2 && supports[i + 1].t < t) i++;
    const s0 = supports[i];
    const s1 = supports[i + 1];
    const span = Math.max(0.001, s1.t - s0.t);
    const u = (t - s0.t) / span;
    const sag = Math.min(1.9, span * 0.045);
    return s0.y + (s1.y - s0.y) * u - sag * 4 * u * (1 - u);
  }

  // Lift any tower whose whole span would leave a chair too close to the
  // snow. Sampling the full span, not just the tower foot, catches the
  // places where the rope has to climb a steeper pitch than the ground.
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    for (const tw of towers) {
      const supIndex = supports.findIndex((s) => Math.abs(s.t - tw.t) < 0.001);
      if (supIndex <= 0) continue;
      const t0 = supports[supIndex - 1].t + 6;
      const t1 = supports[supIndex + 1].t - 6;
      let worst = Infinity;
      for (let t = t0; t <= t1; t += 4) {
        const cx = a.x + dir.x * t;
        const cz = a.z + dir.z * t;
        for (const side of [1, -1]) {
          const gx = cx + perp.x * side * C.LIFT_OFFSET;
          const gz = cz + perp.z * side * C.LIFT_OFFSET;
          const clear = profile(t) - terrain.heightAt(gx, gz);
          if (clear < worst) worst = clear;
        }
      }
      if (worst < 5.2) {
        const deficit = 5.2 - worst;
        tw.top += deficit + 0.5;
        const sup = supports.find((s) => Math.abs(s.t - tw.t) < 0.001);
        if (sup) sup.y = tw.top;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // The closed haul rope: up the climbing side, round the summit, down the
  // other side, round the valley bullwheel.
  const points = [];
  const firstY = stops[0].cableY;
  const lastY = stops[stops.length - 1].cableY;
  const step = 3;
  for (let t = 0; t <= L; t += step) {
    const tt = Math.min(L, t);
    points.push(new THREE.Vector3(
      a.x + dir.x * tt + perp.x * C.LIFT_OFFSET,
      profile(tt),
      a.z + dir.z * tt + perp.z * C.LIFT_OFFSET
    ));
  }
  const arcSteps = 32;
  for (let i = 1; i <= arcSteps; i++) {
    const th = (i / arcSteps) * Math.PI;
    points.push(new THREE.Vector3(
      b.x + perp.x * C.TURN_RADIUS * Math.cos(th) + dir.x * C.TURN_RADIUS * Math.sin(th),
      lastY,
      b.z + perp.z * C.TURN_RADIUS * Math.cos(th) + dir.z * C.TURN_RADIUS * Math.sin(th)
    ));
  }
  for (let t = L; t >= 0; t -= step) {
    const tt = Math.max(0, t);
    points.push(new THREE.Vector3(
      a.x + dir.x * tt - perp.x * C.LIFT_OFFSET,
      profile(tt),
      a.z + dir.z * tt - perp.z * C.LIFT_OFFSET
    ));
  }
  for (let i = 1; i <= arcSteps; i++) {
    const th = (i / arcSteps) * Math.PI;
    points.push(new THREE.Vector3(
      a.x - perp.x * C.TURN_RADIUS * Math.cos(th) - dir.x * C.TURN_RADIUS * Math.sin(th),
      firstY,
      a.z - perp.z * C.TURN_RADIUS * Math.cos(th) - dir.z * C.TURN_RADIUS * Math.sin(th)
    ));
  }

  const loop = mergePoints(points);

  const stations = stops.map((st, index) => {
    const isFirst = index === 0;
    const isLast = index === stops.length - 1;
    const cable = new THREE.Vector3(
      st.x + perp.x * C.LIFT_OFFSET,
      st.cableY,
      st.z + perp.z * C.LIFT_OFFSET
    );
    const boarding = new THREE.Vector3(
      st.x + perp.x * (C.LIFT_OFFSET + 1.6),
      0,
      st.z + perp.z * (C.LIFT_OFFSET + 1.6)
    );
    boarding.y = terrain.heightAt(boarding.x, boarding.z);
    const ground = new THREE.Vector3(
      st.platform.x,
      terrain.heightAt(st.platform.x, st.platform.z),
      st.platform.z
    );
    const station = {
      platform: st.platform,
      s: distanceAlong(points, cable),
      label: st.platform.name,
      tangent: isLast ? dir.clone().negate() : dir.clone(),
      perp: perp.clone(),
      cable,
      boarding,
      ground,
      stop: new THREE.Vector3(st.x, st.base, st.z),
      stopT: st.t,
      cableY: st.cableY,
      mid: !isFirst && !isLast,
      unloadOnly: isLast,
      slots: [],
      exitPoint: boarding.clone(),
      wheel: null,
    };
    return station;
  });

  return {
    line,
    dir,
    perp,
    length: L,
    loop,
    towers,
    stations,
    anchors: [firstY, lastY],
  };
}

/* ------------------------------------------------------------------ */
/* Stations                                                            */
/* ------------------------------------------------------------------ */

function signBoard(texture, w, h, x, y, z, rotY = 0) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
  );
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  return mesh;
}

function altitude(terrain, p) {
  return Math.round(terrain.heightAt(p.x, p.z) + 1070).toLocaleString('en-US');
}

// A valley or summit terminal: a long snow deck beside the haul rope, a
// covered bullwheel where the chairs turn, a queue gate and the name board.
export function buildChairTerminal(cableway, station, terrain, scene, kind) {
  const line = cableway.line;
  const dir = cableway.dir;
  const perp = cableway.perp;
  const yaw = Math.atan2(dir.x, dir.z);
  const stop = station.stop;
  const isTop = kind === 'top';
  const group = new THREE.Group();
  group.position.set(stop.x, stop.y, stop.z);
  group.rotation.y = yaw;

  const local = (lx, lz) => {
    const wx = stop.x + dir.x * lz - perp.x * lx;
    const wz = stop.z + dir.z * lz - perp.z * lx;
    return new THREE.Vector3(wx, terrain.heightAt(wx, wz), wz);
  };
  const cableLocalY = station.cableY - stop.y;

  const deckW = isTop ? 16 : 18;
  const deckD = isTop ? 20 : 24;
  const deckZ = isTop ? -1 : 0;

  // Snow deck, cut into the slope on the uphill side and standing on timber
  // on the downhill side.
  group.add(box(deckW, 0.3, deckD, deckMat, -5.4, 0.15, deckZ));
  group.add(box(deckW - 0.5, 0.12, deckD - 0.5, snowMat, -5.4, 0.33, deckZ));
  for (const sz of [-deckD * 0.42, 0, deckD * 0.42]) {
    for (const sx of [-11.2, -5.4, 0.4]) {
      const p = local(sx, deckZ + sz);
      const h = stop.y + 0.2 - p.y;
      if (h > 0.5) group.add(box(0.34, h, 0.34, timber, sx, -h / 2, deckZ + sz));
    }
  }

  // The loading lane queue, only in the valley: posts and a rope leading to
  // the gate where the chairs pass.
  if (!isTop) {
    for (let i = 0; i < 8; i++) {
      const z = -1.2 - i * 1.4;
      group.add(box(0.1, 1.05, 0.1, railMat, -8.6, 0.8, deckZ + z));
      group.add(box(0.1, 1.05, 0.1, railMat, -7.0, 0.8, deckZ + z));
      if (i < 7) {
        group.add(box(0.06, 0.08, 1.4, railMat, -8.6, 1.3, deckZ + z - 0.7));
        group.add(box(0.06, 0.08, 1.4, railMat, -7.0, 1.3, deckZ + z - 0.7));
      }
    }
    group.add(box(1.7, 0.03, 12.2, 0xd8cdb8, -7.8, 0.4, deckZ - 6.2));
    group.add(box(0.2, 0.06, 12.2, 0xbfb39d, -8.65, 0.41, deckZ - 6.2));
    group.add(box(0.2, 0.06, 12.2, 0xbfb39d, -6.95, 0.41, deckZ - 6.2));
  }

  // Roof over the deck and the bullwheel.
  const roofZ = isTop ? 1.5 : -1.5;
  const roofD = isTop ? 26 : 28;
  group.add(box(19, 0.36, roofD, roofMat, -4.9, 5.5, roofZ));
  group.add(box(19.4, 0.14, roofD + 0.4, snowMat, -4.9, 5.75, roofZ));
  for (const sz of [-roofD * 0.46, roofD * 0.46]) {
    for (const sx of [-13.4, 3.6]) {
      group.add(box(0.46, 5.4, 0.46, steel, sx, 2.7, roofZ + sz));
    }
  }
  group.add(box(19.2, 0.5, 0.4, timberLight, -4.9, 5.1, roofZ - roofD * 0.5));
  group.add(box(19.2, 0.5, 0.4, timberLight, -4.9, 5.1, roofZ + roofD * 0.5));

  // The bullwheel at the end of the line, on the loop's turnaround.
  if (isTop || kind === 'base') {
    const wheelZ = 0;
    const wheel = new THREE.Group();
    wheel.position.set(0, cableLocalY, wheelZ);
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(2.25, 2.25, 0.24, 24),
      new THREE.MeshStandardMaterial({ color: 0x8a939c, roughness: 0.45, metalness: 0.6 })
    );
    wheel.add(disc);
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 0.42, 12),
      new THREE.MeshStandardMaterial({ color: 0x4a525b, roughness: 0.5, metalness: 0.5 })
    );
    wheel.add(hub);
    for (let i = 0; i < 6; i++) {
      const spoke = box(4.0, 0.1, 0.16, steel, 0, 0.24, 0);
      spoke.rotation.y = (i / 6) * Math.PI;
      wheel.add(spoke);
    }
    group.add(wheel);
    station.wheel = wheel;

    // A low guard rail around the wheel.
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2;
      group.add(box(0.1, 0.9, 0.1, railMat, Math.cos(a0) * 3.2, 0.7, wheelZ + Math.sin(a0) * 3.2));
    }
  }

  // Operator hut on the quiet side of the deck.
  const hut = new THREE.Group();
  hut.position.set(2.2, 0, deckZ + (isTop ? -5.5 : 6.5));
  hut.add(box(4.2, 2.7, 4.6, timber, 0, 1.35, 0));
  hut.add(box(4.7, 0.28, 5.1, roofMat, 0, 2.95, 0));
  hut.add(box(1.2, 0.9, 0.08, glassMat, -1.0, 1.9, 2.31));
  hut.add(box(0.8, 1.9, 0.1, timberLight, 1.4, 0.95, 2.31));
  group.add(hut);

  // Boards: the main fascia over the platform, and a totem at the foot.
  const area = isTop ? 'Summit Station' : 'Valley Station';
  const detail = isTop
    ? `${altitude(terrain, stop)} M · 4-SEAT CHAIR`
    : `${altitude(terrain, stop)} M · MID & PEAK`;
  const fascia = makeSignTexture({
    title: line.name.toUpperCase(),
    subtitle: area.toUpperCase(),
    detail,
    color: line.color,
    accent: '#ffffff',
  });
  group.add(signBoard(fascia, 11.2, 1.8, -13.7, 5.9, roofZ - 1.5, -Math.PI / 2));
  group.add(signBoard(fascia, 11.2, 1.8, -4.9, 6.2, roofZ - roofD * 0.5 - 0.25, 0));

  const totem = makeSignTexture({
    title: line.name.toUpperCase(),
    subtitle: isTop ? 'GET OFF HERE' : 'QUEUE HERE',
    detail: isTop ? 'SKI DOWN FROM THE SUMMIT' : 'SAFETY BAR LOWERS ON DEPARTURE',
    color: line.color,
    accent: '#ffffff',
    vertical: true,
  });
  group.add(signBoard(totem, 1.4, 2.4, -6.2, 1.6, deckZ + deckD * 0.48, Math.PI));
  group.add(box(0.12, 2.7, 0.12, steel, -6.9, 1.35, deckZ + deckD * 0.48));
  group.add(box(0.12, 2.7, 0.12, steel, -5.5, 1.35, deckZ + deckD * 0.48));

  // A snow ramp off the downhill edge, so the deck reads as a cut terrace.
  const rampStart = deckZ + deckD * 0.5;
  group.add(box(8.4, 0.12, 9, snowMat, -6.5, 0.18, rampStart + 4.2));

  scene.add(group);
  station.group = group;

  const base = local(-7.2, deckZ + (isTop ? 4.4 : 0.2));
  station.boarding = new THREE.Vector3(base.x, terrain.heightAt(base.x, base.z), base.z);
  const out = local(-6.6, deckZ - deckD * 0.5 - 1.5);
  station.exitPoint = new THREE.Vector3(out.x, terrain.heightAt(out.x, out.z), out.z);

  if (!isTop) {
    const slots = [];
    for (let i = 0; i < 10; i++) {
      const p = local(-7.8, deckZ - 1.0 - i * 1.1);
      slots.push(new THREE.Vector3(p.x, terrain.heightAt(p.x, p.z) + 0.4, p.z));
    }
    station.slots = slots;
  }
  return group;
}

// A mid station is a pass-through: a low deck under a short roof beside the
// climbing rope, with a gate on the snow rather than a turnaround hall.
export function buildChairMidStation(cableway, station, terrain, scene) {
  const line = cableway.line;
  const dir = cableway.dir;
  const perp = cableway.perp;
  const yaw = Math.atan2(dir.x, dir.z);
  const stop = station.stop;
  const group = new THREE.Group();
  group.position.set(stop.x, stop.y, stop.z);
  group.rotation.y = yaw;

  const local = (lx, lz) => {
    const wx = stop.x + dir.x * lz - perp.x * lx;
    const wz = stop.z + dir.z * lz - perp.z * lx;
    return new THREE.Vector3(wx, terrain.heightAt(wx, wz), wz);
  };

  // Deck beside the climbing rope, with a snow edge and timber steps.
  group.add(box(9.6, 0.28, 15, deckMat, -5.8, 0.14, 0));
  group.add(box(9.1, 0.1, 14.5, snowMat, -5.8, 0.31, 0));
  for (const sz of [-7, 0, 7]) {
    for (const sx of [-10.2, -5.8, -1.4]) {
      const p = local(sx, sz);
      const h = stop.y + 0.2 - p.y;
      if (h > 0.5) group.add(box(0.3, h, 0.3, timber, sx, -h / 2, sz));
    }
  }
  for (let i = 0; i < 8; i++) {
    group.add(box(0.1, 1.0, 0.1, railMat, -10.4, 0.75, -6.3 + i * 1.8));
    if (i < 7) group.add(box(0.06, 0.08, 1.8, railMat, -10.4, 1.22, -5.4 + i * 1.8));
  }

  // Short roof over the deck and the rope.
  group.add(box(13, 0.32, 17, roofMat, -5.4, 5.2, 0));
  group.add(box(13.4, 0.12, 17.4, snowMat, -5.4, 5.43, 0));
  for (const sz of [-7.5, 7.5]) {
    for (const sx of [-11.0, 0.2]) {
      group.add(box(0.4, 5.1, 0.4, steel, sx, 2.55, sz));
    }
  }
  group.add(box(13.2, 0.4, 0.36, timberLight, -5.4, 4.9, -8.5));

  const sign = makeSignTexture({
    title: line.name.toUpperCase(),
    subtitle: 'MID STATION',
    detail: `${altitude(terrain, stop)} M · NORDHANG BELOW`,
    color: line.color,
    accent: '#ffffff',
  });
  group.add(signBoard(sign, 9.2, 1.5, -11.9, 4.4, 0, -Math.PI / 2));
  group.add(signBoard(sign, 9.2, 1.5, -5.4, 5.8, -9.0, 0));

  // A bench and a trail board where the unloaded skiers turn downhill.
  group.add(box(2.2, 0.14, 0.5, timberLight, -7.8, 0.75, 4.0));
  group.add(box(0.16, 0.6, 0.5, timberLight, -8.8, 0.5, 4.0));
  group.add(box(0.16, 0.6, 0.5, timberLight, -6.8, 0.5, 4.0));

  scene.add(group);
  station.group = group;

  const boarding = local(-8.0, 0);
  station.boarding = new THREE.Vector3(boarding.x, terrain.heightAt(boarding.x, boarding.z), boarding.z);

  // A short queue on the deck: the mid station loads as well as unloads, so
  // skiers climbing from the bench can carry on to the summit.
  const slots = [];
  for (let i = 0; i < 7; i++) {
    const p = local(-8.3, -1.0 - i * 1.05);
    slots.push(new THREE.Vector3(p.x, terrain.heightAt(p.x, p.z) + 0.4, p.z));
  }
  station.slots = slots;

  const exit = local(-7.0, -10.6);
  station.exitPoint = new THREE.Vector3(exit.x, terrain.heightAt(exit.x, exit.z), exit.z);
  return group;
}
