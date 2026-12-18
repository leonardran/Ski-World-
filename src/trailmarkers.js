// Ski World — piste furniture: boundary poles and ropes, trailhead boards,
// difficulty markers, a grooming report and the beginner-area signposts.
import * as THREE from '../vendor/three.module.js';
import { clamp } from './terrain.js';

const DIFF_TITLE = { green: 'EASY', blue: 'INTERMEDIATE', red: 'ADVANCED', black: 'EXPERT' };
const SHAPE = { green: 'circle', blue: 'square', red: 'diamond', black: 'double' };
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif';
const INK = '#101b26';
const SUB = '#3d4d5c';

const POLE_SPACING = 24;
const MARKER_SPACING = 175;

/* ------------------------------------------------------------------ */
/* canvas helpers                                                      */
/* ------------------------------------------------------------------ */

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function shade(hex, amount) {
  const c = new THREE.Color(hex);
  if (amount < 0) c.multiplyScalar(1 + amount);
  else c.lerp(new THREE.Color(0xffffff), amount);
  return '#' + c.getHexString();
}

function drawBadge(ctx, shape, cx, cy, size, fill, stroke = null, strokeWidth = 0) {
  const half = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(0, 0, half, 0, Math.PI * 2);
  } else if (shape === 'square') {
    roundedRect(ctx, -half, -half, size, size, size * 0.14);
  } else if (shape === 'diamond') {
    const d = half * 0.82;
    ctx.moveTo(0, -d);
    ctx.lineTo(d, 0);
    ctx.lineTo(0, d);
    ctx.lineTo(-d, 0);
    ctx.closePath();
  } else if (shape === 'double') {
    const d = half * 0.48;
    for (const ox of [-half * 0.46, half * 0.46]) {
      ctx.moveTo(ox, -d);
      ctx.lineTo(ox + d, 0);
      ctx.lineTo(ox, d);
      ctx.lineTo(ox - d, 0);
      ctx.closePath();
    }
  }
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke && strokeWidth > 0) {
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
  ctx.restore();
}

function fitFont(ctx, text, maxWidth, size, weight) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && s > 16) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
  return s;
}

function pill(ctx, text, x, y, size, bg, fg) {
  ctx.font = `700 ${size}px ${FONT}`;
  const w = ctx.measureText(text).width + size * 1.6;
  const h = size * 1.9;
  roundedRect(ctx, x, y - h / 2, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + size * 0.8, y + 1);
  return w;
}

function boardBackground(ctx, W, H) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#fbfdff');
  grad.addColorStop(1, '#dbe8f2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(10,20,30,0.5)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);
}

function downhillArrow(ctx, ax, ay, color, size) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(8, size * 0.012);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(ax, ay - size * 0.07);
  ctx.lineTo(ax, ay + size * 0.07);
  ctx.moveTo(ax - size * 0.042, ay + size * 0.028);
  ctx.lineTo(ax, ay + size * 0.078);
  ctx.lineTo(ax + size * 0.042, ay + size * 0.028);
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* sign artwork                                                        */
/* ------------------------------------------------------------------ */

function trailheadTexture(run) {
  const W = 1024;
  const H = 640;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  boardBackground(ctx, W, H);

  ctx.fillStyle = run.color;
  ctx.fillRect(5, 5, W - 10, 62);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText('TRAILHEAD', 52, 37);

  drawBadge(ctx, SHAPE[run.diff], 112, 206, 132, run.color, INK, 6);

  fitFont(ctx, run.name, 720, 112, 700);
  ctx.fillStyle = INK;
  ctx.fillText(run.name, 206, 194);

  ctx.font = `700 46px ${FONT}`;
  ctx.fillStyle = SUB;
  ctx.fillText(`${DIFF_TITLE[run.diff]} · ${run.diff.toUpperCase()} PISTE`, 208, 294);

  pill(
    ctx,
    run.groomed ? 'GROOMED · CORDUROY' : 'NATURAL SNOW',
    208,
    380,
    38,
    run.groomed ? run.color : '#25333f',
    '#ffffff'
  );

  ctx.font = `600 42px ${FONT}`;
  ctx.fillStyle = INK;
  ctx.fillText(
    `${(run.length / 1000).toFixed(1)} km · ${Math.round(run.drop)} m descent`,
    208,
    476
  );

  ctx.fillStyle = SUB;
  ctx.font = `600 26px ${FONT}`;
  ctx.fillText('SKI WORLD · ALPINE RESORT', 52, 582);
  ctx.textAlign = 'right';
  ctx.fillText('GREEN · BLUE · RED · BLACK', W - 52, 582);

  downhillArrow(ctx, W - 104, 230, INK, W);

  return makeTexture(c);
}

function markerTexture(run) {
  const W = 640;
  const H = 400;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  boardBackground(ctx, W, H);
  ctx.fillStyle = run.color;
  ctx.fillRect(5, 5, W - 10, 26);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  drawBadge(ctx, SHAPE[run.diff], 92, 158, 112, run.color, INK, 5);

  fitFont(ctx, run.name, 430, 66, 700);
  ctx.fillStyle = INK;
  ctx.fillText(run.name, 170, 150);

  ctx.font = `700 30px ${FONT}`;
  ctx.fillStyle = SUB;
  ctx.fillText(`${DIFF_TITLE[run.diff]} · ${run.groomed ? 'GROOMED' : 'NATURAL'}`, 172, 220);

  ctx.font = `600 23px ${FONT}`;
  ctx.fillStyle = SUB;
  ctx.fillText('TRAIL MARKER', 172, 344);

  return makeTexture(c);
}

function reportTexture(runs) {
  const W = 1400;
  const H = 900;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  boardBackground(ctx, W, H);

  ctx.fillStyle = '#0d1a26';
  ctx.fillRect(5, 5, W - 10, 176);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(5, 181, W - 10, 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 76px ${FONT}`;
  ctx.fillText('PISTE REPORT', 56, 90);
  ctx.fillStyle = 'rgba(205,226,244,0.7)';
  ctx.font = `600 31px ${FONT}`;
  ctx.fillText('TALSTATION · 1,408 m · UPDATED 06:40', 58, 146);

  ctx.fillStyle = SUB;
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText('PISTE', 58, 220);
  ctx.fillText('RATING', 640, 220);
  ctx.fillText('GROOMING', 970, 220);

  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const y = 274 + i * 74;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(16,30,44,0.05)' : 'rgba(16,30,44,0)';
    ctx.fillRect(44, y - 31, W - 88, 62);
    ctx.fillStyle = run.color;
    ctx.fillRect(58, y - 23, 16, 46);
    drawBadge(ctx, SHAPE[run.diff], 108, y, 42, run.color, INK, 3);
    ctx.fillStyle = INK;
    ctx.font = `700 42px ${FONT}`;
    ctx.fillText(run.name, 148, y);
    ctx.fillStyle = SUB;
    ctx.font = `600 26px ${FONT}`;
    ctx.fillText(`${DIFF_TITLE[run.diff]} · ${run.diff.toUpperCase()}`, 640, y);
    ctx.fillStyle = run.groomed ? '#1f7a44' : SUB;
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText(run.groomed ? 'GROOMED' : 'NATURAL', 970, y);
    ctx.fillStyle = SUB;
    ctx.font = `600 22px ${FONT}`;
    ctx.fillText(`${(run.length / 1000).toFixed(1)} km`, 1225, y);
  }

  ctx.fillStyle = '#0d1a26';
  ctx.fillRect(5, H - 92, W - 10, 87);
  ctx.fillStyle = 'rgba(220,236,248,0.72)';
  ctx.font = `600 25px ${FONT}`;
  ctx.fillText('DORFBAHN ↑ · GIPFELBAHN ↑ — LIFTS OPERATING', 56, H - 48);
  ctx.textAlign = 'right';
  ctx.fillText('CORDUROY MACHINES OUT FROM 04:00', W - 56, H - 48);

  return makeTexture(c);
}

function beginnerTexture() {
  const W = 1024;
  const H = 520;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#3fbf68');
  grad.addColorStop(1, '#217a3f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(10,30,18,0.5)';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, W - 12, H - 12);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fillRect(6, 6, W - 12, 14);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `700 28px ${FONT}`;
  ctx.fillText('LEARNING ZONE', 54, 66);

  ctx.fillStyle = '#ffffff';
  fitFont(ctx, 'BEGINNER AREA', 890, 140, 700);
  ctx.fillText('BEGINNER AREA', 52, 190);

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  fitFont(ctx, 'WALD WEG · GREEN PISTE · EASY GRADIENT', 910, 54, 600);
  ctx.fillText('WALD WEG · GREEN PISTE · EASY GRADIENT', 56, 290);

  drawBadge(ctx, 'circle', 92, 386, 62, '#ffffff');
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, 'GROOMED EVERY MORNING · PATROLLED', 800, 36, 700);
  ctx.fillText('GROOMED EVERY MORNING · PATROLLED', 140, 387);

  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = `600 24px ${FONT}`;
  ctx.fillText('SKI WORLD · ALPINE RESORT', 56, 458);

  return makeTexture(c);
}

function saddleTexture(runs) {
  const W = 1200;
  const H = 720;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  boardBackground(ctx, W, H);

  ctx.fillStyle = '#0d1a26';
  ctx.fillRect(5, 5, W - 10, 172);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 74px ${FONT}`;
  ctx.fillText('SATTELSTATION', 54, 84);
  ctx.fillStyle = 'rgba(205,226,244,0.7)';
  ctx.font = `600 32px ${FONT}`;
  ctx.fillText('1,960 m · DORFBAHN TOP', 56, 140);

  const picks = ['sonnenhang', 'waldweg'];
  const list = runs.filter((r) => picks.includes(r.id));
  for (let i = 0; i < list.length; i++) {
    const run = list[i];
    const y = 278 + i * 118;
    drawBadge(ctx, SHAPE[run.diff], 98, y, 62, run.color, INK, 4);
    ctx.fillStyle = INK;
    ctx.font = `700 54px ${FONT}`;
    ctx.fillText(run.name, 152, y - 6);
    ctx.fillStyle = SUB;
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(`${DIFF_TITLE[run.diff]} · ${run.groomed ? 'GROOMED' : 'NATURAL'}`, 152, y + 38);
    ctx.fillStyle = INK;
    ctx.font = `700 54px ${FONT}`;
    ctx.fillText('↓', 1040, y);
  }

  ctx.fillStyle = SUB;
  ctx.font = `600 26px ${FONT}`;
  ctx.fillText('GIPFELBAHN ↑ · 2,270 m', 56, 656);
  ctx.textAlign = 'right';
  ctx.fillText('TRAIL MAP: M', W - 56, 656);

  return makeTexture(c);
}

/* ------------------------------------------------------------------ */
/* Trail markers                                                       */
/* ------------------------------------------------------------------ */

export class TrailMarkers {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.root = new THREE.Group();
    this.root.name = 'trail-markers';
    this.posts = [];
  }

  build() {
    this._boundaryLines();
    for (const run of this.terrain.runs) this._trailhead(run);
    for (const run of this.terrain.runs) this._difficultyMarkers(run);

    const green = this.terrain.runs.find((r) => r.id === 'waldweg');
    if (green) this._beginnerSign(green);

    this._baseReport();
    this._saddleJunction();
    this._summitStation();

    this._buildPosts();
    this.scene.add(this.root);
  }

  /* ---------------------------------------------------------- boundary */

  _boundaryLines() {
    const poles = [];
    const ropePos = [];
    const ropeCol = [];

    for (const run of this.terrain.runs) {
      const samples = run.samples;
      if (!samples || samples.length < 4) continue;
      const color = new THREE.Color(run.color);
      const step = Math.max(1, Math.round(POLE_SPACING / (run.length / (samples.length - 1))));

      for (const side of [-1, 1]) {
        let prev = null;
        for (let i = 2; i < samples.length - 2; i += step) {
          const p = samples[i];
          const q = samples[Math.min(samples.length - 1, i + 1)];
          const t = samples[Math.max(0, i - 1)];
          let tx = q[0] - t[0];
          let tz = q[1] - t[1];
          const tl = Math.hypot(tx, tz) || 1;
          tx /= tl;
          tz /= tl;
          const rx = tz * side;
          const rz = -tx * side;
          const edge = run.width * 0.5 + 0.7;
          const x = p[0] + rx * edge;
          const z = p[1] + rz * edge;
          const ground = this.terrain.heightAt(x, z);
          poles.push({ x, z, ground, top: ground + 1.55, color });
          const point = new THREE.Vector3(x, ground + 0.85, z);
          if (prev) {
            ropePos.push(prev.x, prev.y, prev.z, point.x, point.y, point.z);
            ropeCol.push(color.r, color.g, color.b, color.r, color.g, color.b);
          }
          prev = point;
        }
      }
    }

    const poleGeo = new THREE.CylinderGeometry(0.055, 0.075, 1, 6);
    poleGeo.translate(0, 0.5, 0);
    const poleMat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05 });
    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, poles.length);
    poleMesh.name = 'boundary-poles';
    poleMesh.frustumCulled = false;
    poleMesh.castShadow = true;

    const capGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.14, 6);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
    const capMesh = new THREE.InstancedMesh(capGeo, capMat, poles.length);
    capMesh.name = 'boundary-pole-caps';
    capMesh.frustumCulled = false;

    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (let i = 0; i < poles.length; i++) {
      const p = poles[i];
      matrix.compose(
        new THREE.Vector3(p.x, p.ground, p.z),
        quat,
        scale.set(1, p.top - p.ground, 1)
      );
      poleMesh.setMatrixAt(i, matrix);
      poleMesh.setColorAt(i, p.color);
      matrix.compose(
        new THREE.Vector3(p.x, p.top - 0.07, p.z),
        quat,
        scale.set(1, 1, 1)
      );
      capMesh.setMatrixAt(i, matrix);
    }
    poleMesh.instanceMatrix.needsUpdate = true;
    if (poleMesh.instanceColor) poleMesh.instanceColor.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    this.root.add(poleMesh, capMesh);

    const ropeGeo = new THREE.BufferGeometry();
    ropeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ropePos, 3));
    ropeGeo.setAttribute('color', new THREE.Float32BufferAttribute(ropeCol, 3));
    const ropeMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
    });
    const rope = new THREE.LineSegments(ropeGeo, ropeMat);
    rope.name = 'boundary-ropes';
    rope.frustumCulled = false;
    this.root.add(rope);
  }

  /* ------------------------------------------------------- trailheads */

  _trailhead(run) {
    const samples = run.samples;
    if (!samples || samples.length < 8) return;
    const i = Math.min(6, samples.length - 2);
    const p = samples[i];
    const q = samples[Math.min(samples.length - 1, i + 2)];
    let tx = q[0] - p[0];
    let tz = q[1] - p[1];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;

    const rx = tz;
    const rz = -tx;
    const offset = run.width * 0.5 + 5.2;
    const x = p[0] + rx * offset;
    const z = p[1] + rz * offset;

    this._sign(x, z, Math.atan2(-tx, -tz), 2.8, 1.72, 2.55, trailheadTexture(run), 2);
  }

  /* --------------------------------------------------------- markers */

  _difficultyMarkers(run) {
    const samples = run.samples;
    if (!samples || samples.length < 8) return;
    const tex = markerTexture(run);
    const geo = new THREE.PlaneGeometry(1.62, 1.01);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const spots = [];
    for (let s = 120; s < run.length - 60; s += MARKER_SPACING) {
      const t = s / run.length;
      const i = clamp(Math.round(t * (samples.length - 1)), 1, samples.length - 2);
      const p = samples[i];
      const q = samples[i + 1];
      let tx = q[0] - p[0];
      let tz = q[1] - p[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const side = spots.length % 2 === 0 ? 1 : -1;
      const rx = tz * side;
      const rz = -tx * side;
      const offset = run.width * 0.5 + 2.4;
      const x = p[0] + rx * offset;
      const z = p[1] + rz * offset;
      spots.push({ x, z, yaw: Math.atan2(-tx, -tz) });
    }
    if (!spots.length) return;

    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    mesh.name = 'markers-' + run.id;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const axis = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      const ground = this.terrain.heightAt(s.x, s.z);
      const center = ground + 1.65;
      quat.setFromAxisAngle(axis, s.yaw);
      matrix.compose(new THREE.Vector3(s.x, center, s.z), quat, one);
      mesh.setMatrixAt(i, matrix);
      const px = s.x - 0.11 * Math.sin(s.yaw);
      const pz = s.z - 0.11 * Math.cos(s.yaw);
      this.posts.push({
        x: px,
        z: pz,
        ground: this.terrain.heightAt(px, pz),
        top: center + 0.5,
      });
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.root.add(mesh);
  }

  /* ------------------------------------------------------- base signs */

  _beginnerSign(green) {
    const samples = green.samples;
    const i = Math.round((samples.length - 1) * 0.86);
    const p = samples[clamp(i, 1, samples.length - 2)];
    const q = samples[Math.min(samples.length - 1, i + 1)];
    let tx = q[0] - p[0];
    let tz = q[1] - p[1];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const rx = tz;
    const rz = -tx;
    const x = p[0] + rx * (green.width * 0.5 + 9);
    const z = p[1] + rz * (green.width * 0.5 + 9);
    this._sign(x, z, Math.atan2(-tx, -tz), 3.2, 1.63, 2.45, beginnerTexture(), 2);
  }

  _baseReport() {
    // The report board doubles as the base-station wayfinding sign.
    const tex = reportTexture(this.terrain.runs);
    this._sign(262, 1032, Math.PI * 1.02, 3.6, 2.31, 2.85, tex, 3);
  }

  _saddleJunction() {
    const tex = saddleTexture(this.terrain.runs);
    this._sign(-6, -198, Math.PI, 3.4, 2.04, 2.55, tex, 2);
  }

  _summitStation() {
    const W = 1200;
    const H = 700;
    const c = makeCanvas(W, H);
    const ctx = c.getContext('2d');
    boardBackground(ctx, W, H);

    ctx.fillStyle = '#0d1a26';
    ctx.fillRect(5, 5, W - 10, 176);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 72px ${FONT}`;
    ctx.fillText('GIPFELSTATION', 54, 82);
    ctx.fillStyle = 'rgba(205,226,244,0.7)';
    ctx.font = `600 32px ${FONT}`;
    ctx.fillText('2,270 m · GIPFELBAHN TOP', 56, 140);

    const picks = ['gipfel', 'graben', 'panorama'];
    const list = this.terrain.runs.filter((r) => picks.includes(r.id));
    for (let i = 0; i < list.length; i++) {
      const run = list[i];
      const y = 248 + i * 108;
      drawBadge(ctx, SHAPE[run.diff], 98, y, 58, run.color, INK, 4);
      ctx.fillStyle = INK;
      ctx.font = `700 60px ${FONT}`;
      ctx.fillText(run.name, 152, y - 6);
      ctx.fillStyle = SUB;
      ctx.font = `600 28px ${FONT}`;
      ctx.fillText(`${DIFF_TITLE[run.diff]} · ${run.groomed ? 'GROOMED' : 'NATURAL SNOW'}`, 152, y + 38);
      ctx.fillStyle = INK;
      ctx.font = `700 54px ${FONT}`;
      ctx.fillText('↓', 1044, y);
    }

    ctx.fillStyle = SUB;
    ctx.font = `600 25px ${FONT}`;
    ctx.fillText('EXPERT TERRAIN · IF IN DOUBT, TAKE THE PISTE', 56, 640);

    this._sign(-70, -850, Math.PI, 3.4, 1.98, 2.55, makeTexture(c), 2);
  }

  /* ----------------------------------------------------------- pieces */

  _sign(x, z, yaw, w, h, center, texture, postCount) {
    const ground = this.terrain.heightAt(x, z);
    const group = new THREE.Group();
    group.name = 'sign';
    group.position.set(x, ground, z);
    group.rotation.y = yaw;

    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    board.position.set(0, center, 0);
    board.castShadow = true;
    board.receiveShadow = true;
    group.add(board);
    this.root.add(group);

    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const offsets = [];
    if (postCount === 2) {
      offsets.push(-w * 0.36, w * 0.36);
    } else if (postCount === 3) {
      offsets.push(-w * 0.4, 0, w * 0.4);
    }

    for (const ox of offsets) {
      // Stand the posts just behind the board so they never cover its face.
      const wx = x + ox * cos - 0.14 * sin;
      const wz = z - ox * sin - 0.14 * cos;
      this.posts.push({
        x: wx,
        z: wz,
        ground: this.terrain.heightAt(wx, wz),
        top: ground + center + h * 0.5,
      });
    }
  }

  _buildPosts() {
    if (!this.posts.length) return;
    const geo = new THREE.CylinderGeometry(0.05, 0.072, 1, 6);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2b3138,
      roughness: 0.62,
      metalness: 0.28,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, this.posts.length);
    mesh.name = 'sign-posts';
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (let i = 0; i < this.posts.length; i++) {
      const p = this.posts[i];
      const height = Math.max(0.4, p.top - p.ground);
      matrix.compose(
        new THREE.Vector3(p.x, p.ground, p.z),
        quat,
        scale.set(1, height, 1)
      );
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.root.add(mesh);
  }
}
