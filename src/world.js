// Ski World — the mountain world: sky, lighting, forest, lake, village, lifts
import * as THREE from '../vendor/three.module.js';
import { WORLD_SIZE, HALF, clamp, lerp, smoothstep, RUNS } from './terrain.js';
import { LIFT_LINES, PLATFORMS } from './lifts/liftData.js';
import { PisteMarkers } from './markers.js';

// deterministic rng so the world is the same on every reload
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

export const SUN_DIR = new THREE.Vector3(-0.46, 0.31, 0.56).normalize();

// The map and the forest corridors read the network's own lines. A line with a
// middle station contributes one segment per pair of stops, so the map draws the
// whole alignment and the trees clear the whole corridor. The lift itself is
// built by src/lifts/network.js, not here.
export const LIFTS = LIFT_LINES.flatMap((line) => {
  const ends = line.stations.map((id) => PLATFORMS[id]);
  const segments = [];
  for (let i = 0; i < ends.length - 1; i++) {
    const a = ends[i];
    const b = ends[i + 1];
    segments.push({
      id: line.id + (ends.length > 2 ? '-' + i : ''),
      name: line.name,
      type: line.type,
      a: [a.x, a.z],
      b: [b.x, b.z],
      color: line.colorCss,
      seats: line.seats,
    });
  }
  return segments;
});

// The village at the foot of the lifts. Shared with the resort map so the
// buildings drawn on the map sit exactly where the chalets stand in the world.
export const VILLAGE_SPOTS = [
  [120, 950, 0.4, 1.0], [70, 1030, 0.9, 0.9], [150, 1070, 1.6, 1.05],
  [235, 1110, 2.4, 0.95], [320, 1045, 3.0, 1.1], [352, 950, 0.2, 0.85],
  [88, 1140, 1.1, 0.9], [190, 1170, 2.0, 1.0], [300, 1160, 2.7, 0.85],
  [30, 990, 3.4, 0.8], [380, 1010, 2.2, 0.9], [45, 1105, 1.4, 0.95],
];

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.12, 1.0);
  vec3 col = mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.52));
  float sd = max(dot(d, normalize(sunDir)), 0.0);
  col += sunColor * pow(sd, 900.0) * 2.4;
  col += sunColor * pow(sd, 14.0) * 0.26;
  col = mix(col, horizonColor * 0.93, smoothstep(0.0, -0.12, d.y));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class World {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.obstacles = [];
    this.grid = new Map();
    this.lifts = [];
    this.sunDir = SUN_DIR.clone();
  }

  build() {
    this.terrain.build();
    this._fog();
    this._sky();
    this._lights();
    this.scene.add(this.terrain.mesh);
    this._distantRidges();
    this._frozenLake();
    this._village();
    this._forest();
    this._rocks();
    this.markers = new PisteMarkers(this.scene, this.terrain);
    this.markers.build();
  }

  _fog() {
    this.scene.fog = new THREE.FogExp2(0xc9dcec, 0.000105);
  }

  _sky() {
    const geo = new THREE.SphereGeometry(6500, 32, 18);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1d4d8c) },
        horizonColor: { value: new THREE.Color(0xd3e4f3) },
        sunDir: { value: this.sunDir },
        sunColor: { value: new THREE.Color(0xffeccb) },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.name = 'sky';
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  _lights() {
    this.hemi = new THREE.HemisphereLight(0xbcd8f5, 0x55636f, 0.62);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff0d4, 3.5);
    this.sun.castShadow = true;
    const s = 170;
    this.sun.shadow.camera.left = -s;
    this.sun.shadow.camera.right = s;
    this.sun.shadow.camera.top = s;
    this.sun.shadow.camera.bottom = -s;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 1100;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.9;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  }

  /* ---------------------------------------------- distant scenery */

  _ridgeBand(radius, baseY, minH, maxH, color, seed) {
    const segments = 240;
    const positions = [];
    const top = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const wave =
        0.5 +
        0.30 * Math.sin(a * 2.3 + seed) +
        0.15 * Math.sin(a * 5.7 + seed * 1.7) +
        0.10 * Math.sin(a * 11.3 + seed * 0.6);
      const n = clamp(wave, 0.05, 1);
      top.push(baseY + minH + (maxH - minH) * n);
    }
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      positions.push(x, baseY - 900, z, x, top[i], z);
    }
    const idx = [];
    for (let i = 0; i < segments; i++) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      idx.push(a, d, b, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'ridge';
    return mesh;
  }

  _distantRidges() {
    const far = this._ridgeBand(3900, 160, 320, 1180, 0x8ea5bf, 3.7);
    const near = this._ridgeBand(3000, 60, 190, 760, 0xaec3d8, 9.1);
    this.scene.add(far, near);
  }

  /* ---------------------------------------------- frozen lake */

  _frozenLake() {
    const geo = new THREE.CircleGeometry(1, 56);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xc6deee,
      roughness: 0.16,
      metalness: 0.15,
      transparent: true,
      opacity: 0.96,
    });
    const ice = new THREE.Mesh(geo, mat);
    ice.scale.set(275, 1, 205);
    ice.rotation.x = -Math.PI / 2;
    ice.position.set(-430, 321.2, 1150);
    ice.receiveShadow = true;
    ice.name = 'lake';
    this.scene.add(ice);

    // A bright snow rim banks up against the ice.
    const rim = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0xeef6fc, roughness: 0.9 })
    );
    rim.scale.set(287, 1, 217);
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(-430, 321.05, 1150);
    rim.receiveShadow = true;
    this.scene.add(rim);

    // Wind cracks across the ice.
    const cracks = [];
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.82;
      const x0 = -430 + Math.cos(a) * 270 * r;
      const z0 = 1150 + Math.sin(a) * 200 * r;
      const len = 24 + Math.random() * 70;
      const b = a + (Math.random() - 0.5) * 1.4;
      const x1 = x0 + Math.cos(b) * len;
      const z1 = z0 + Math.sin(b) * len;
      cracks.push(
        new THREE.Vector3(x0, 321.45, z0),
        new THREE.Vector3(x1, 321.45, z1)
      );
    }
    const crackGeo = new THREE.BufferGeometry().setFromPoints(cracks);
    const crackMat = new THREE.LineBasicMaterial({
      color: 0x8fb6cf,
      transparent: true,
      opacity: 0.55,
    });
    const crackMesh = new THREE.LineSegments(crackGeo, crackMat);
    crackMesh.name = 'lake-cracks';
    this.scene.add(crackMesh);
  }

  /* ---------------------------------------------- village */

  _gable(w, d, h, mat) {
    const shape = new THREE.Shape();
    shape.moveTo(-w * 0.56, 0);
    shape.lineTo(w * 0.56, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d * 1.06, bevelEnabled: false });
    geo.translate(0, 0, -d * 0.53);
    return new THREE.Mesh(geo, mat);
  }

  _chalet(x, z, rot, scale, rand) {
    const t = this.terrain;
    const y = t.heightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y - 0.2, z);
    group.rotation.y = rot + (rand() - 0.5) * 0.3;

    const bw = 5.6 * scale, bd = 7.4 * scale, bh = 4.1 * scale;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(bw, bh, bd),
      new THREE.MeshStandardMaterial({ color: 0x6d4a33, roughness: 0.85 })
    );
    body.position.y = bh / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const roof = this._gable(bw * 1.12, bd, 3.0 * scale, new THREE.MeshStandardMaterial({ color: 0xe9eff6, roughness: 0.72 }));
    roof.position.y = bh;
    roof.castShadow = true;
    group.add(roof);

    const winMat = new THREE.MeshStandardMaterial({
      color: 0x2a2622,
      emissive: 0xffc877,
      emissiveIntensity: 0.6,
      roughness: 0.4,
    });
    for (let i = -1; i <= 1; i += 2) {
      for (let j = -1; j <= 1; j += 2) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.0, 0.08), winMat);
        win.position.set(i * bw * 0.26, bh * 0.48, j * bd * 0.5);
        group.add(win);
      }
    }
    this.scene.add(group);
    this._addObstacle(x, z, Math.max(bw, bd) * 0.58, 'chalet');
  }

  _church(x, z, rot, scale) {
    const t = this.terrain;
    const y = t.heightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y - 0.2, z);
    group.rotation.y = rot;

    const stone = new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(5.4 * scale, 6.4 * scale, 10.4 * scale), stone);
    body.position.y = 3.2 * scale;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const naveRoof = this._gable(5.9 * scale, 10.4 * scale, 3.2 * scale, new THREE.MeshStandardMaterial({ color: 0x6f7f8d, roughness: 0.7 }));
    naveRoof.position.y = 6.4 * scale;
    naveRoof.castShadow = true;
    group.add(naveRoof);

    // tower at the valley end of the nave
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.4 * scale, 11.4 * scale, 3.4 * scale), stone);
    tower.position.set(0, 5.7 * scale, 5.5 * scale);
    tower.castShadow = true;
    group.add(tower);

    // clock face, warm and readable at a distance
    const clock = new THREE.Mesh(
      new THREE.CircleGeometry(1.05 * scale, 20),
      new THREE.MeshStandardMaterial({ color: 0xf6e6b4, emissive: 0xffdca0, emissiveIntensity: 0.35, roughness: 0.5 })
    );
    clock.position.set(0, 9.5 * scale, 7.22 * scale);
    group.add(clock);

    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(2.5 * scale, 6.6 * scale, 4),
      new THREE.MeshStandardMaterial({ color: 0x556d80, roughness: 0.5, metalness: 0.35 })
    );
    spire.position.set(0, 14.7 * scale, 5.5 * scale);
    spire.rotation.y = Math.PI / 4;
    spire.castShadow = true;
    group.add(spire);

    // the cross on top
    const gold = new THREE.MeshStandardMaterial({ color: 0xd9b45c, roughness: 0.35, metalness: 0.8 });
    const cv = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.5, 0.09), gold);
    cv.position.set(0, 18.6 * scale, 5.5 * scale);
    group.add(cv);
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.09, 0.09), gold);
    ch.position.set(0, 18.9 * scale, 5.5 * scale);
    group.add(ch);

    this.scene.add(group);
    this._addObstacle(x, z, 3.2 * scale, 'church');
  }

  _village() {
    const rand = mulberry32(4242);
    for (const [x, z, rot, s] of VILLAGE_SPOTS) this._chalet(x, z, rot, s, rand);

    // The two landmarks that give the village its silhouette from the
    // mountain: the church tower and the big hotel by the lift plaza.
    this._church(196, 1032, 0.25, 1.0);

    const hotelMat = new THREE.MeshStandardMaterial({ color: 0xd8c9b4, roughness: 0.8 });
    const hotelRoof = new THREE.MeshStandardMaterial({ color: 0x6c7d8c, roughness: 0.7 });
    const hx = 272, hz = 1012;
    const hy = this.terrain.heightAt(hx, hz);
    const hotel = new THREE.Group();
    hotel.position.set(hx, hy - 0.2, hz);
    hotel.rotation.y = 0.9;
    const hb = new THREE.Mesh(new THREE.BoxGeometry(15, 13, 9), hotelMat);
    hb.position.y = 6.5;
    hb.castShadow = true;
    hb.receiveShadow = true;
    hotel.add(hb);
    const hr = this._gable(16, 9, 4.2, hotelRoof);
    hr.position.y = 13;
    hr.castShadow = true;
    hotel.add(hr);
    for (const fy of [4.2, 8.0]) {
      for (let i = -2; i <= 2; i++) {
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 1.5, 0.1),
          new THREE.MeshStandardMaterial({ color: 0x2a2622, emissive: 0xffc877, emissiveIntensity: 0.5, roughness: 0.4 })
        );
        win.position.set(i * 2.6, fy, 4.55);
        hotel.add(win);
      }
    }
    this.scene.add(hotel);
    this._addObstacle(hx, hz, 8.4, 'hotel');
  }

  /* ---------------------------------------------- forest & rocks */

  _forest() {
    const t = this.terrain;
    const rand = mulberry32(9001);
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.95, flatShading: true });

    const MAX = 2800;
    const trunkGeo = new THREE.CylinderGeometry(0.07, 0.13, 1, 5);
    trunkGeo.translate(0, 0.5, 0);
    const coneGeo = new THREE.ConeGeometry(1, 1, 8);
    coneGeo.translate(0, 0.5, 0);

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, MAX);
    const canopies = new THREE.InstancedMesh(coneGeo, foliageMat, MAX);
    trunks.castShadow = true;
    canopies.castShadow = true;
    trunks.name = 'treetrunks';
    canopies.name = 'treecanopies';

    const color = new THREE.Color();
    const nv = new THREE.Vector3();
    const treePositions = [];
    let n = 0;
    let tries = 0;

    while (n < MAX && tries < MAX * 22) {
      tries++;
      const x = (rand() * 2 - 1) * 1480;
      const z = (rand() * 2 - 1) * 1480;
      const h = t.heightAt(x, z);
      // The tree line climbs to about 2 000 m; above it only bare rock and
      // snow, with a scattering of wind-bent trees just below.
      if (h > 960 + rand() * 50 || h < 332) continue;
      const nrm = t.normalAt(x, z, nv);
      if (nrm.y < 0.6) continue;
      if (t.pisteAt(x, z) > 0.12) continue;
      const dx = x + 430, dz = z - 1150;
      if ((dx * dx) / (300 * 300) + (dz * dz) / (225 * 225) < 1.15) continue;
      const vdx = x - 210, vdz = z - 1000;
      if (vdx * vdx + vdz * vdz < 235 * 235) continue;
      let onLift = false;
      for (const lift of LIFTS) {
        const ax = lift.a[0], az = lift.a[1], bx = lift.b[0], bz = lift.b[1];
        const abx = bx - ax, abz = bz - az;
        const len2 = abx * abx + abz * abz;
        let tt = ((x - ax) * abx + (z - az) * abz) / len2;
        tt = clamp(tt, 0, 1);
        const px = ax + abx * tt, pz = az + abz * tt;
        if ((x - px) ** 2 + (z - pz) ** 2 < 13 * 13) { onLift = true; break; }
      }
      if (onLift) continue;

      const density = 0.24 + 0.76 * (1 - smoothstep(700, 960, h));
      if (rand() > density) continue;

      const H = 14 * (0.62 + rand() * 0.75);
      const y = h - 0.1;
      const rx = x + (rand() - 0.5) * 1.5;
      const rz = z + (rand() - 0.5) * 1.5;
      const rotY = rand() * Math.PI * 2;

      const tm = new THREE.Matrix4().compose(
        new THREE.Vector3(rx, y, rz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
        new THREE.Vector3(H * 0.1, H * 0.28, H * 0.1)
      );
      trunks.setMatrixAt(n, tm);

      const cm = new THREE.Matrix4().compose(
        new THREE.Vector3(rx, y + H * 0.22, rz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
        new THREE.Vector3(H * 0.21, H * 0.76, H * 0.21)
      );
      canopies.setMatrixAt(n, cm);
      const g = 0.8 + rand() * 0.35;
      color.setRGB(0.14 * g, 0.29 * g, 0.18 * g);
      canopies.setColorAt(n, color);
      treePositions.push(rx, rz, 0.42);
      n++;
    }

    trunks.count = n;
    canopies.count = n;
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    this.scene.add(trunks, canopies);
    this.treeCount = n;

    for (let i = 0; i < treePositions.length; i += 3) {
      this._addObstacle(treePositions[i], treePositions[i + 1], treePositions[i + 2], 'tree');
    }
  }

  _rocks() {
    const t = this.terrain;
    const rand = mulberry32(777);
    const MAX = 620;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a8580, roughness: 0.95, flatShading: true });
    const rocks = new THREE.InstancedMesh(geo, mat, MAX);
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    const m = new THREE.Matrix4();
    let n = 0;
    let tries = 0;
    while (n < MAX && tries < MAX * 20) {
      tries++;
      const x = (rand() * 2 - 1) * 1450;
      const z = (rand() * 2 - 1) * 1450;
      const h = t.heightAt(x, z);
      if (h < 330) continue;
      if (t.pisteAt(x, z) > 0.15) continue;
      const slope = t.slopeAt(x, z);
      const steepish = slope > 0.55 && slope < 1.25 ? 1 : 0;
      const high = smoothstep(700, 860, h);
      if (rand() > steepish * 0.7 + high * 0.5) continue;
      const s = 0.7 + rand() * 2.6;
      m.compose(
        new THREE.Vector3(x, h + s * 0.2, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * 3, rand() * 6, rand() * 3)),
        new THREE.Vector3(s, s * (0.6 + rand() * 0.5), s * (0.8 + rand() * 0.4))
      );
      rocks.setMatrixAt(n, m);
      this._addObstacle(x, z, s * 0.55, 'rock');
      n++;
    }
    rocks.count = n;
    rocks.instanceMatrix.needsUpdate = true;
    this.scene.add(rocks);
  }

  _addObstacle(x, z, r, type) {
    const o = { x, z, r, type };
    this.obstacles.push(o);
    const key = Math.floor(x / 16) + ',' + Math.floor(z / 16);
    let arr = this.grid.get(key);
    if (!arr) { arr = []; this.grid.set(key, arr); }
    arr.push(o);
  }

  collide(x, z, radius) {
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    let best = null;
    let bestD = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = this.grid.get((cx + dx) + ',' + (cz + dz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const o = arr[i];
          const ddx = o.x - x, ddz = o.z - z;
          const d2 = ddx * ddx + ddz * ddz;
          const rr = o.r + radius;
          if (d2 < rr * rr && d2 < bestD) {
            bestD = d2;
            best = o;
          }
        }
      }
    }
    return best;
  }

  /* ---------------------------------------------- per-frame update */

  update(dt, camera, focus) {
    if (!this.sky) return;
    this.sky.position.copy(camera.position);

    const target = this.sun.target;
    target.position.copy(focus);
    target.updateMatrixWorld();
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 620);
    this.sun.updateMatrixWorld();

    void dt;
    void focus;
  }
}
