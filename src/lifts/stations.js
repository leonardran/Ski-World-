// Ski World — the lift stations: platform, roof, queue lane and signage.
//
// Every line end is its own station with a boarding platform beside the
// climbing leg, a queue lane painted on the deck, a covered shelter over the
// turnaround bullwheel, and signs that say where the line goes. The buildings
// are timber and glass, the machinery housings are painted in the line colour,
// and the queue is a marked lane the riders wait in.
//
// Station-local frame: +Z runs along the line (towards the other end), -X runs
// outward from the line (towards the platform side).

import * as THREE from '../../vendor/three.module.js';
import { makeSignTexture } from './signs.js';

const timber = new THREE.MeshStandardMaterial({ color: 0x6a4c34, roughness: 0.85 });
const timberLight = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.85 });
const roofMat = new THREE.MeshStandardMaterial({ color: 0xe8edf1, roughness: 0.8 });
const steelMat = new THREE.MeshStandardMaterial({ color: 0x3a4149, roughness: 0.5, metalness: 0.6 });
const deckMat = new THREE.MeshStandardMaterial({ color: 0x8a7054, roughness: 0.92 });
const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f8, roughness: 0.75 });
const railMat = new THREE.MeshStandardMaterial({ color: 0x2b3138, roughness: 0.5, metalness: 0.5 });
const glassMat = new THREE.MeshStandardMaterial({
  color: 0xb9d9ea, transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.3,
  depthWrite: false, side: THREE.DoubleSide,
});

const STATION_AREA = {
  village: 'the Village plaza',
  mid: 'Mid Ridge',
  summit: 'the summit',
  westridge: 'the west lookout',
  eastbase: 'the east village',
  eastpeak: 'the east peak',
};

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function buildStation(cableway, station, terrain, scene) {
  const line = cableway.line;
  const dir = cableway.dir;
  const perp = cableway.perp;
  const yaw = Math.atan2(dir.x, dir.z);
  const isTram = line.type === 'tram';
  const colorMat = new THREE.MeshStandardMaterial({ color: line.color, roughness: 0.6 });

  // World point for a station-local (lx along -perp, lz along dir) offset.
  const local = (lx, lz) => {
    const wx = station.ground.x + dir.x * lz - perp.x * lx;
    const wz = station.ground.z + dir.z * lz - perp.z * lx;
    return new THREE.Vector3(wx, 0, wz);
  };

  // The first station's platform lies towards the line, the second's towards
  // the line from the other side; turning the whole station round keeps the
  // platform on the climbing leg at both ends.
  const atTopEnd = cableway.stations[1] === station;
  const group = new THREE.Group();
  group.position.set(station.ground.x, station.boarding.y, station.ground.z);
  group.rotation.y = yaw + (atTopEnd ? Math.PI : 0);

  // A snow bank wraps the terrace into the slope: the station sits on a
  // broad apron of snow rather than on a wall, so it never reads as buried
  // or as perched in the air.
  const bank = new THREE.Mesh(
    new THREE.CylinderGeometry(18.5, 35, 22, 18, 1, false),
    new THREE.MeshStandardMaterial({ color: 0xe9eff4, roughness: 0.94, flatShading: true })
  );
  bank.position.set(-0.7, -11, 5.6);
  bank.castShadow = true;
  bank.receiveShadow = true;
  group.add(bank);
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(19.2, 20.2, 0.7, 18, 1, false),
    new THREE.MeshStandardMaterial({ color: 0xd4dee6, roughness: 0.9, flatShading: true })
  );
  rim.position.set(-0.7, -0.25, 5.6);
  rim.receiveShadow = true;
  group.add(rim);

  // The turnaround is behind the platform: a covered machinery hall.
  const hall = new THREE.Group();
  hall.add(box(12.4, 5.3, 8.2, colorMat, 0, 2.65, -4.1));
  hall.add(box(12.9, 0.4, 8.7, roofMat, 0, 5.45, -4.1));
  hall.add(box(12.6, 0.16, 8.4, 0x2a3038, 0, 0.09, -4.1));
  for (let i = 0; i < 4; i++) {
    const lx = 4.4 - i * 2.9;
    hall.add(box(0.7, 2.2, 0.12, 0x232a31, lx, 3.6, -0.06));
  }
  const wheel = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.4, 0.5, 26),
    new THREE.MeshStandardMaterial({ color: 0x8a939c, roughness: 0.45, metalness: 0.6 })
  );
  wheel.rotation.x = Math.PI / 2;
  wheel.position.set(0, 5.55, -4.1);
  wheel.castShadow = true;
  hall.add(wheel);
  group.add(hall);

  const other = otherEndName(cableway, station);
  const lineTitle = line.name.toUpperCase();
  const stationTitle = station.platform.name.toUpperCase();

  // The back wall: a low timber balustrade with a glazed upper half,
  // closing the uphill side of the platform without walling in the view.
  const backWall = new THREE.Group();
  backWall.add(box(0.34, 2.4, 24, timber, 7.1, 1.2, 4.4));
  for (let i = 0; i < 6; i++) {
    backWall.add(box(0.08, 2.4, 1.9, glassMat, 6.94, 3.6, -6.4 + i * 3.7));
    backWall.add(box(0.12, 2.7, 0.24, timberLight, 6.96, 3.6, -7.6 + i * 3.7));
  }
  for (let i = 0; i < 3; i++) {
    backWall.add(box(0.42, 0.28, 24, timberLight, 7.1, 0.14 + i * 1.05, 4.4));
  }
  // The station's name, facing the platform and the queue.
  const wallSign = makeSignTexture({
    title: line.name.toUpperCase(),
    subtitle: stationTitle,
    detail: `TO ${other.toUpperCase()} · ${line.seats} SEATS`,
    color: line.color,
    accent: '#ffffff',
  });
  const wallSignMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 1.8),
    new THREE.MeshBasicMaterial({ map: wallSign, side: THREE.FrontSide })
  );
  wallSignMesh.position.set(6.9, 3.5, 2.6);
  wallSignMesh.rotation.y = -Math.PI / 2;
  backWall.add(wallSignMesh);
  backWall.add(box(7.8, 2.0, 0.12, colorMat, 7.0, 3.5, 2.6));
  group.add(backWall);

  // Warm light strips under the roof make the platform readable at night too.
  const lite = new THREE.MeshBasicMaterial({ color: 0xffe3b0 });
  group.add(box(9.5, 0.08, 0.16, lite, -1.2, 5.78, -2.4));
  group.add(box(9.5, 0.08, 0.16, lite, -1.2, 5.78, 12.8));

  // Roof over the platform and the turnaround: broad and low, snow on top.
  const roof = new THREE.Group();
  roof.add(box(17.2, 0.34, 32, roofMat, -0.7, 6.06, 5.4));
  roof.add(box(17.6, 0.14, 32.4, snowMat, -0.7, 6.3, 5.4));
  roof.add(box(17.4, 0.5, 0.4, timberLight, -0.7, 5.7, -10.4));
  roof.add(box(17.4, 0.5, 0.4, timberLight, -0.7, 5.7, 21.2));
  const columns = [
    [-8.9, -8.8], [-8.9, -1], [-8.9, 6.8], [-8.9, 13.6], [-8.9, 20.4],
    [6.2, 20.4], [6.2, 13.6], [6.2, 6.8],
  ];
  for (const [cx, cz] of columns) {
    roof.add(box(0.42, 5.75, 0.42, steelMat, cx, 2.88, cz));
    roof.add(box(0.7, 0.2, 0.7, steelMat, cx, 0.12, cz));
  }
  roof.add(box(0.18, 0.18, 22, steelMat, -8.9, 5.5, 5.8));
  group.add(roof);

  // The platform: a deck along the climbing leg, with a snow-cleared edge.
  const platform = new THREE.Group();
  const deckLength = 24;
  platform.add(box(3.6, 0.24, deckLength, deckMat, -6.1, 0.13, 9.5));
  platform.add(box(0.2, 0.18, deckLength, snowMat, -4.2, 0.15, 9.5));
  for (let i = 0; i < 7; i++) {
    const z = -1 + i * 3.6;
    platform.add(box(3.8, 0.6, 0.22, timberLight, -6.1, -0.02, z - 0.2));
  }
  // short piles so the deck sits on the slope rather than in it
  for (let i = 0; i < 5; i++) {
    const z = 1 + i * 4.2;
    platform.add(box(0.36, 2.6, 0.36, timber, -7.6, -1.1, z));
    platform.add(box(0.36, 2.6, 0.36, timber, -4.7, -1.1, z));
  }
  for (let i = 0; i < 12; i++) {
    const z = -1.6 + i * 2.0;
    platform.add(box(0.1, 1.05, 0.1, railMat, -8.0, 0.78, z));
    if (i < 11) platform.add(box(0.06, 0.08, 2.0, railMat, -8.0, 1.28, z + 1.0));
  }
  platform.add(box(3.7, 0.1, 0.1, railMat, -6.1, 1.28, 21.2));
  platform.add(box(3.7, 0.1, 0.1, railMat, -6.1, 1.28, -2.2));
  group.add(platform);

  // The queue lane: a painted strip with stanchions leading to the gates.
  const queue = new THREE.Group();
  queue.add(box(1.7, 0.03, 12.6, 0xe2d9c9, -5.9, 0.27, 13.2));
  queue.add(box(0.24, 0.03, 12.6, 0xd3c8b5, -5.2, 0.28, 13.2));
  queue.add(box(0.24, 0.03, 12.6, 0xd3c8b5, -6.6, 0.28, 13.2));
  for (let i = 0; i < 8; i++) {
    const z = 7.6 + i * 1.5;
    queue.add(box(0.08, 0.95, 0.08, railMat, -5.15, 0.7, z));
    queue.add(box(0.08, 0.95, 0.08, railMat, -6.66, 0.7, z));
    queue.add(box(0.06, 0.07, 1.5, railMat, -5.15, 1.12, z + 0.75));
    queue.add(box(0.06, 0.07, 1.5, railMat, -6.66, 1.12, z + 0.75));
  }
  group.add(queue);

  // Signage: a fascia over the platform edge, a totem at the queue
  // entrance, and a board over the roof end facing arriving skiers.
  const fascia = makeSignTexture({
    title: lineTitle,
    subtitle: stationTitle,
    detail: `${other} · ${line.seats} SEATS · ${isTram ? 'AERIAL TRAM' : 'GONDOLA'}`,
    color: line.color,
    accent: '#ffffff',
  });
  const fasciaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(12.6, 2.0),
    new THREE.MeshBasicMaterial({ map: fascia, side: THREE.FrontSide })
  );
  fasciaMesh.position.set(-9.0, 5.9, 5.6);
  fasciaMesh.rotation.y = -Math.PI / 2;
  group.add(fasciaMesh);
  group.add(box(0.1, 2.1, 12.7, colorMat, -8.93, 5.9, 5.6));

  const totem = makeSignTexture({
    title: lineTitle,
    subtitle: `TO ${other.toUpperCase()}`,
    detail: `${line.seats} SEATS · ${isTram ? 'TRAM' : 'CONTINUOUS CABINS'}`,
    color: line.color,
    accent: '#ffffff',
    vertical: true,
  });
  const totemBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 2.5),
    new THREE.MeshBasicMaterial({ map: totem, side: THREE.FrontSide })
  );
  totemBoard.position.set(-6.2, 1.95, 20.3);
  group.add(totemBoard);
  group.add(box(1.6, 2.6, 0.12, colorMat, -6.2, 1.95, 20.24));
  group.add(box(0.12, 2.7, 0.12, steelMat, -5.55, 1.35, 20.35));
  group.add(box(0.12, 2.7, 0.12, steelMat, -6.85, 1.35, 20.35));

  const nameBoard = makeSignTexture({
    title: stationTitle,
    subtitle: `ON THE ${line.name.toUpperCase()}`,
    detail: `TRANSFER · ${STATION_AREA[station.platform.area] || station.platform.name}`,
    color: 0x2b3138,
    accent: '#ffffff',
  });
  const nameMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 1.3),
    new THREE.MeshBasicMaterial({ map: nameBoard, side: THREE.FrontSide })
  );
  nameMesh.position.set(-3.2, 5.4, 21.5);
  group.add(nameMesh);
  group.add(box(6.5, 1.4, 0.12, steelMat, -3.2, 5.4, 21.44));

  group.add(box(0.5, 0.8, 0.5, railMat, -7.4, 0.6, 1.4));
  group.add(box(0.44, 0.4, 12.6, snowMat, -3.3, 0.2, 8.4));

  scene.add(group);

  const slots = [];
  for (let i = 0; i < 11; i++) {
    const p = local(-5.9, 7.2 + i * 1.05);
    slots.push(new THREE.Vector3(p.x, station.boarding.y + 0.15, p.z));
  }

  const exit = local(-6.7, 4.2);
  station.group = group;
  station.slots = slots;
  station.exitPoint = new THREE.Vector3(exit.x, station.boarding.y + 0.15, exit.z);
  return group;
}

function otherEndName(cableway, station) {
  const other = cableway.stations.find((s) => s !== station);
  return other ? other.platform.name : 'the mountain';
}
