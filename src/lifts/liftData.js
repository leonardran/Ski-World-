// Ski World — the lift network data.
//
// Four cableways knit the whole mountain together, the way a real resort
// connects its terrain: the Dorfbahn climbs from the village to Mid Ridge,
// the Gipfelbahn carries on to the summit, the Panoramabahn crosses to the
// western ridge over a forested bowl, and the Gletscherbahn is a
// thirty-rider aerial tram from the east side of the village to the east
// peak. Gondolas run as continuous loops with their own stations, platforms
// and queues; the tram shuttles between its terminals with a long dwell.

export const LIFT_LINES = [
  {
    id: 'dorf',
    name: 'Dorfbahn',
    subtitle: 'Village Gondola',
    type: 'gondola',
    short: 'G1',
    color: 0xd8402f,
    colorCss: '#d8402f',
    seats: 8,
    cabins: 11,
    speed: 16,
    stations: ['village', 'mid'],
    blurb: 'Village plaza to the Mid Ridge terrace, over rooftops and pine.',
  },
  {
    id: 'gipfel',
    name: 'Gipfelbahn',
    subtitle: 'Summit Gondola',
    type: 'gondola',
    short: 'G2',
    color: 0x2f6fd0,
    colorCss: '#2f6fd0',
    seats: 10,
    cabins: 12,
    speed: 15,
    stations: ['mid-gipfel', 'summit'],
    blurb: 'The long climb from Mid Ridge to the summit snowfield.',
  },
  {
    id: 'panorama',
    name: 'Panoramabahn',
    subtitle: 'Panorama Gondola',
    type: 'gondola',
    short: 'G3',
    color: 0xe0a12b,
    colorCss: '#e0a12b',
    seats: 8,
    cabins: 11,
    speed: 14,
    stations: ['mid-panorama', 'westridge'],
    blurb: 'Mid Ridge to the western lookout, high over the Graben valley.',
  },
  {
    id: 'gletscher',
    name: 'Gletscherbahn',
    subtitle: 'Glacier Cable Car',
    type: 'tram',
    short: 'T1',
    color: 0x2f8f6b,
    colorCss: '#2f8f6b',
    seats: 30,
    cabins: 6,
    speed: 19,
    dwell: 13,
    stations: ['eastbase', 'eastpeak'],
    blurb: 'Thirty riders a cabin, from the east village to the east peak.',
  },
  {
    id: 'panorama-express',
    name: 'Panorama Express',
    subtitle: 'Summit Quad Chair',
    type: 'chair',
    short: 'C1',
    color: 0xff6a2a,
    colorCss: '#ff6a2a',
    seats: 4,
    cabins: 54,
    speed: 12,
    stations: ['chairbase', 'chairmid', 'chairtop'],
    blurb: 'Open quad chairs from the village plaza, over the mid bench, to Panorama Peak.',
  },
];

// One platform = one line end: its own building, its own boarding point and
// its own queue. The Mid Ridge plazas sit a short walk apart, which makes the
// transfer part of the mountain rather than a menu.
export const PLATFORMS = {
  village: {
    id: 'village', name: 'Village Base', area: 'village',
    x: 109, z: 1073, deck: 5.6, seed: 11,
    sign: 'DORFBAHN', boardSide: 1,
  },
  mid: {
    id: 'mid', name: 'Mid Ridge', area: 'mid',
    x: 220, z: -50, deck: 5.2, seed: 12,
    sign: 'DORFBAHN', boardSide: -1,
  },
  'mid-gipfel': {
    id: 'mid-gipfel', name: 'Mid Ridge', area: 'mid',
    x: 245, z: -12, deck: 5.0, seed: 13,
    sign: 'GIPFELBAHN', boardSide: 1,
  },
  summit: {
    id: 'summit', name: 'Summit', area: 'summit',
    x: -160, z: -1040, deck: 4.4, seed: 14,
    sign: 'GIPFELBAHN', boardSide: 1,
  },
  'mid-panorama': {
    id: 'mid-panorama', name: 'Mid Ridge', area: 'mid',
    x: 120, z: 60, deck: 5.0, seed: 15,
    sign: 'PANORAMABAHN', boardSide: -1,
  },
  westridge: {
    id: 'westridge', name: 'West Ridge', area: 'westridge',
    x: -880, z: -480, deck: 4.4, seed: 16,
    sign: 'PANORAMABAHN', boardSide: 1,
  },
  eastbase: {
    id: 'eastbase', name: 'Glacier Base', area: 'eastbase',
    x: 240, z: 1020, deck: 5.4, seed: 17,
    sign: 'GLETSCHERBAHN', boardSide: 1,
  },
  eastpeak: {
    id: 'eastpeak', name: 'Glacier Peak', area: 'eastpeak',
    x: 640, z: -820, deck: 4.4, seed: 18,
    sign: 'GLETSCHERBAHN', boardSide: 1,
  },
  chairbase: {
    id: 'chairbase', name: 'Panorama Base', area: 'village',
    x: 240, z: 1000, deck: 5.6, seed: 21,
    sign: 'PANORAMA EXPRESS', boardSide: 1,
  },
  chairmid: {
    id: 'chairmid', name: 'Panorama Mid', area: 'mid',
    x: 490, z: 0, deck: 5.0, seed: 22,
    sign: 'PANORAMA EXPRESS', boardSide: 1, mid: true,
  },
  chairtop: {
    id: 'chairtop', name: 'Panorama Peak', area: 'summit',
    x: 680, z: -760, deck: 4.6, seed: 23,
    sign: 'PANORAMA EXPRESS', boardSide: 1,
  },
};

// The two terminals of a line, for menus and signs.
export function lineEnds(line) {
  return line.stations.map((id) => PLATFORMS[id]);
}

// Which platform serves a line from the station the player is standing at.
// Mid Ridge is the only transfer: its three platforms are a short walk apart.
export function platformsForLineAt(line, stationId) {
  for (const id of line.stations) {
    const p = PLATFORMS[id];
    if (!p) continue;
    if (id === stationId) return p;
  }
  const here = PLATFORMS[stationId];
  if (here) {
    const sameArea = line.stations
      .map((id) => PLATFORMS[id])
      .find((p) => p && p.area === here.area);
    if (sameArea) return sameArea;
  }
  return null;
}

export function platformLabel(id) {
  const p = PLATFORMS[id];
  return p ? p.name : id;
}
