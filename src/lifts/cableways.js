// Ski World — the cableways: tower line, cable loop and station stops.
//
// A lift line is one closed loop of cable: up one side, round a bullwheel at
// the top station, back down the other side and round again at the bottom.
// The loop is sampled into a polyline with cumulative distance so cabins can
// be placed, boarded and slowed at the stations. Towers are steel portals
// straddling the loop, and their tops are raised until the cable clears the
// terrain everywhere along the line.

import * as THREE from '../../vendor/three.module.js';
import { PLATFORMS } from './liftData.js';

const CABLE_ABOVE_GROUND = 4.5;   // at the platforms, cabin floor ~0.35 up
const CLEARANCE = 6.9;            // cable above the snow mid-line
const TURN_RADIUS = 4.2;
const LIFT_OFFSET = 4.2;

const steel = new THREE.MeshStandardMaterial({ color: 0x8f98a1, roughness: 0.52, metalness: 0.62 });
const cableMat = new THREE.MeshStandardMaterial({ color: 0x1f252c, roughness: 0.42, metalness: 0.5 });
const sheaveMat = new THREE.MeshStandardMaterial({ color: 0x3b424b, roughness: 0.5, metalness: 0.55 });

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpE = new THREE.Euler();
const up = new THREE.Vector3(0, 1, 0);

function box(w, h, d) {
  return new THREE.BoxGeometry(w, h, d);
}

// The level of the station terrace. The station pads level the ground
// under the whole building first, so the stop point is already on the
// graded terrace and the platform sits just above it.
function platformHeight(stop, terrain) {
  return terrain.heightAt(stop.x, stop.z) + 0.55;
}

// Build the loop for a line, sampling the cable every `step` metres.
export function makeCableway(line, terrain) {
  const a = PLATFORMS[line.stations[0]];
  const b = PLATFORMS[line.stations[1]];
  const L = Math.hypot(b.x - a.x, b.z - a.z);
  const dir = new THREE.Vector3((b.x - a.x) / L, 0, (b.z - a.z) / L);
  const perp = new THREE.Vector3(-dir.z, 0, dir.x);

  const stopDist = Math.min(13, Math.max(6, L * 0.22));
  const aStop = new THREE.Vector3(a.x, 0, a.z).addScaledVector(dir, stopDist);
  const bStop = new THREE.Vector3(b.x, 0, b.z).addScaledVector(dir, -stopDist);

  // The platform is graded level and sits at the high side of its footprint:
  // the hall, queue and roof can never be swallowed by the snow, whatever
  // the slope under the station. The platform is a low terrace and the
  // cabins hang a step above it.
  const platformA = platformHeight(aStop, terrain);
  const platformB = platformHeight(bStop, terrain);
  const anchorA = platformA + CABLE_ABOVE_GROUND;
  const anchorB = platformB + CABLE_ABOVE_GROUND;

  // Tower feet along the centre line, cable heights tuned until they clear.
  const run = L - 2 * stopDist;
  const spans = Math.max(2, Math.ceil(run / 135));
  const towers = [];
  for (let i = 1; i < spans; i++) {
    const t = stopDist + (run * i) / spans;
    const x = a.x + dir.x * t;
    const z = a.z + dir.z * t;
    const base = terrain.heightAt(x, z);
    const goal = anchorA + (anchorB - anchorA) * (t / L);
    towers.push({
      t,
      x,
      z,
      base,
      top: Math.max(goal + 3.5, base + CLEARANCE + 3.4),
      needs: 0,
    });
  }

  const supports = [{ t: stopDist, y: anchorA }, ...towers.map((tw) => ({ t: tw.t, y: tw.top })), { t: L - stopDist, y: anchorB }];

  // Profile of the cable between the supports, with a soft sag in each span.
  function profile(t) {
    if (t <= stopDist) return anchorA;
    if (t >= L - stopDist) return anchorB;
    let i = 0;
    while (i < supports.length - 2 && supports[i + 1].t < t) i++;
    const s0 = supports[i];
    const s1 = supports[i + 1];
    const span = s1.t - s0.t;
    const u = (t - s0.t) / span;
    const sag = Math.min(5.2, span * 0.05);
    return s0.y + (s1.y - s0.y) * u - sag * 4 * u * (1 - u);
  }

  // Raise the towers until both legs have clearance over the snow.
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let i = 0; i < towers.length; i++) {
      const tw = towers[i];
      let worst = Infinity;
      for (let k = -4; k <= 4; k++) {
        const t = tw.t + k * 5;
        if (t < stopDist || t > L - stopDist) continue;
        const cx = a.x + dir.x * t;
        const cz = a.z + dir.z * t;
        for (const side of [1, -1]) {
          const gx = cx + perp.x * side * LIFT_OFFSET;
          const gz = cz + perp.z * side * LIFT_OFFSET;
          const clear = profile(t) - terrain.heightAt(gx, gz);
          if (clear < worst) worst = clear;
        }
      }
      if (worst < CLEARANCE) {
        const deficit = CLEARANCE - worst;
        tw.top += deficit + 0.6;
        tw.needs++;
        const sup = supports.find((s) => s.t === tw.t);
        if (sup) sup.y = tw.top;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Sample the loop into a polyline.
  const points = [];

  function push(p) {
    points.push(p);
  }

  const step = 3;
  // up leg
  for (let t = 0; t <= L; t += step) {
    const tt = Math.min(L, t);
    const x = a.x + dir.x * tt + perp.x * LIFT_OFFSET;
    const z = a.z + dir.z * tt + perp.z * LIFT_OFFSET;
    push(new THREE.Vector3(x, profile(tt), z));
  }

  // turnaround at B
  const arcSteps = 30;
  for (let i = 1; i <= arcSteps; i++) {
    const th = (i / arcSteps) * Math.PI;
    const x = b.x + perp.x * TURN_RADIUS * Math.cos(th) + dir.x * TURN_RADIUS * Math.sin(th);
    const z = b.z + perp.z * TURN_RADIUS * Math.cos(th) + dir.z * TURN_RADIUS * Math.sin(th);
    push(new THREE.Vector3(x, anchorB, z));
  }
  // down leg
  for (let t = L; t >= 0; t -= step) {
    const tt = Math.max(0, t);
    const x = a.x + dir.x * tt - perp.x * LIFT_OFFSET;
    const z = a.z + dir.z * tt - perp.z * LIFT_OFFSET;
    push(new THREE.Vector3(x, profile(tt), z));
  }
  // turnaround at A
  for (let i = 1; i <= arcSteps; i++) {
    const th = (i / arcSteps) * Math.PI;
    const x = a.x - perp.x * TURN_RADIUS * Math.cos(th) - dir.x * TURN_RADIUS * Math.sin(th);
    const z = a.z - perp.z * TURN_RADIUS * Math.cos(th) - dir.z * TURN_RADIUS * Math.sin(th);
    const p = new THREE.Vector3(x, anchorA, z);
    push(p);
  }
  const segLen = [];
  for (let i = 0; i < points.length; i++) {
    const nx = points[(i + 1) % points.length];
    segLen.push(Math.hypot(nx.x - points[i].x, nx.z - points[i].z));
  }
  const totalLength = segLen.reduce((s, v) => s + v, 0);

  // Stop distances, measured on the closed loop.
  const stopA = sampleDistanceAt(points, new THREE.Vector3(aStop.x + perp.x * LIFT_OFFSET, anchorA, aStop.z + perp.z * LIFT_OFFSET));
  const stopB = sampleDistanceAt(points, new THREE.Vector3(bStop.x + perp.x * LIFT_OFFSET, anchorB, bStop.z + perp.z * LIFT_OFFSET));

  const loop = {
    points: points.map((p) => p.clone()),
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

  const stationA = { platform: a, s: stopA, label: a.name, tangent: dir.clone(), perp: perp.clone() };
  const stationB = { platform: b, s: stopB, label: b.name, tangent: dir.clone().negate(), perp: perp.clone() };
  const aOut = new THREE.Vector3(aStop.x + perp.x * (LIFT_OFFSET + 1.5), 0, aStop.z + perp.z * (LIFT_OFFSET + 1.5));
  const bOut = new THREE.Vector3(bStop.x + perp.x * (LIFT_OFFSET + 1.5), 0, bStop.z + perp.z * (LIFT_OFFSET + 1.5));
  stationA.cable = new THREE.Vector3(aStop.x + perp.x * LIFT_OFFSET, anchorA, aStop.z + perp.z * LIFT_OFFSET);
  stationB.cable = new THREE.Vector3(bStop.x + perp.x * LIFT_OFFSET, anchorB, bStop.z + perp.z * LIFT_OFFSET);
  stationA.boarding = new THREE.Vector3(aOut.x, platformA, aOut.z);
  stationB.boarding = new THREE.Vector3(bOut.x, platformB, bOut.z);
  stationA.platformY = platformA;
  stationB.platformY = platformB;
  stationA.ground = new THREE.Vector3(a.x, platformA, a.z);
  stationB.ground = new THREE.Vector3(b.x, platformB, b.z);

  return {
    line,
    dir,
    perp,
    length: L,
    loop,
    towers,
    stations: [stationA, stationB],
    anchors: [anchorA, anchorB],
  };
}

function sampleDistanceAt(points, target) {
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

// The steel portal towers straddling the loop, instanced across the line.
export function buildTowerMeshes(cableway, scene) {
  const towers = cableway.towers;
  if (!towers.length) return;
  const isTram = cableway.line.type === 'tram';
  const legW = isTram ? 0.62 : 0.5;
  const legGeo = box(legW, 1, legW);
  legGeo.translate(0, 0.5, 0);
  const beamGeo = box(isTram ? 10.4 : 9.2, 0.55, 0.55);
  const sheaveGeo = box(1.1, 0.5, isTram ? 1.5 : 1.1);

  const portal = new THREE.Group();
  const legs = new THREE.InstancedMesh(legGeo, steel, towers.length * 2);
  const beams = new THREE.InstancedMesh(beamGeo, steel, towers.length * 2);
  const sheaves = new THREE.InstancedMesh(sheaveGeo, sheaveMat, towers.length * 2);
  legs.castShadow = true;
  beams.castShadow = true;
  sheaves.castShadow = true;
  portal.name = `towers-${cableway.line.id}`;

  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const yaw = Math.atan2(cableway.dir.x, cableway.dir.z);

  towers.forEach((tw, i) => {
    const cableY = tw.top;
    const h = cableY - tw.base + 0.4;
    const half = LIFT_OFFSET + 0.55;
    for (const side of [-1, 1]) {
      q.setFromAxisAngle(up, yaw);
      v.set(tw.x + cableway.perp.x * side * half, tw.base, tw.z + cableway.perp.z * side * half);
      sc.set(1, h, 1);
      m.compose(v, q, sc);
      legs.setMatrixAt(i * 2 + (side === 1 ? 0 : 1), m);
      v.set(tw.x + cableway.perp.x * side * half, cableY, tw.z + cableway.perp.z * side * half);
      sc.set(1.4, 1, 1);
      m.compose(v, q, sc);
      sheaves.setMatrixAt(i * 2 + (side === 1 ? 0 : 1), m);
    }
    q.setFromAxisAngle(up, yaw);
    v.set(tw.x, cableY + 0.55, tw.z);
    sc.set(1, 1, 1);
    m.compose(v, q, sc);
    beams.setMatrixAt(i * 2, m);
    v.set(tw.x, tw.base + h * 0.45, tw.z);
    m.compose(v, q, sc);
    beams.setMatrixAt(i * 2 + 1, m);
  });

  legs.instanceMatrix.needsUpdate = true;
  beams.instanceMatrix.needsUpdate = true;
  sheaves.instanceMatrix.needsUpdate = true;
  portal.add(legs, beams, sheaves);
  scene.add(portal);
  cableway.towerGroup = portal;
}

// The haul rope: one closed tube around the loop.
export function buildCable(cableway, scene) {
  const curve = new THREE.CatmullRomCurve3(
    cableway.loop.points.map((p) => p.clone()),
    true,
    'catmullrom',
    0.15
  );
  const segments = Math.max(200, Math.round(cableway.loop.totalLength / 2.6));
  const tube = new THREE.TubeGeometry(curve, segments, cableway.line.type === 'tram' ? 0.17 : 0.13, 5, true);
  const mesh = new THREE.Mesh(tube, cableMat);
  mesh.name = `cable-${cableway.line.id}`;
  mesh.castShadow = false;
  scene.add(mesh);
  cableway.cableMesh = mesh;
}

export const CABLE_CONSTANTS = { CABLE_ABOVE_GROUND, CLEARANCE, TURN_RADIUS, LIFT_OFFSET };