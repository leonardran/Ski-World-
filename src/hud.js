// Ski World — HUD, minimap and the resort map
import * as THREE from '../vendor/three.module.js';
import { RUNS, HALF, WORLD_SIZE, clamp, smoothstep } from './terrain.js';
import { LIFTS, VILLAGE_SPOTS } from './world.js';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const DIFF_LABEL = { green: 'Green', blue: 'Blue', red: 'Red', black: 'Black' };
const DIFF_TITLE = { green: 'EASY', blue: 'INTERMEDIATE', red: 'ADVANCED', black: 'EXPERT' };
const SHAPE = { green: 'circle', blue: 'square', red: 'diamond', black: 'diamond' };
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif';

export class HUD {
  constructor(terrain, skier) {
    this.terrain = terrain;
    this.skier = skier;
    this.timer = 1;
    this.runTimer = 0;
    this.current = null;
    this.bigMapBuilt = false;
    this.bigOpen = false;
    this.bigTimer = 0;
    this.bigBase = null;
    this.bigCtx = null;
  }

  init() {
    this.el = {
      hud: document.getElementById('hud'),
      speed: document.getElementById('speed'),
      altitude: document.getElementById('altitude'),
      compass: document.getElementById('compass'),
      bearing: document.getElementById('bearing'),
      runChip: document.getElementById('run-chip'),
      runName: document.getElementById('run-name'),
      map: document.getElementById('minimap'),
      bigMap: document.getElementById('big-map-canvas'),
      legend: document.getElementById('map-legend'),
    };
    this.mini = this.el.map;
    this.miniCtx = this.mini.getContext('2d');
    this.mapBase = document.createElement('canvas');
    this.mapBase.width = this.mapBase.height = 360;
    this._drawMap(this.mapBase, 360);

    if (this.el.bigMap) {
      this.el.bigMap.width = this.el.bigMap.height = 760;
      this.bigCtx = this.el.bigMap.getContext('2d');
      this.bigBase = document.createElement('canvas');
      this.bigBase.width = this.bigBase.height = 760;
      this._drawMap(this.bigBase, 760);
      this._copyBigMap();
      this._buildLegend();
      this.bigMapBuilt = true;
    }
  }

  _buildLegend() {
    if (!this.el.legend) return;
    const rows = this.terrain.runs.map((run) => {
      const km = (run.length / 1000).toFixed(1);
      const drop = Math.round(run.drop);
      return `<li><span class="swatch ${SHAPE[run.diff]}" style="background:${run.color}"></span>
        <span class="rname">${run.name}</span>
        <span class="rdiff">${DIFF_LABEL[run.diff]}</span>
        <span class="rstats">${km} km · ${drop} m · ${run.groomed ? 'GROOMED' : 'NATURAL'}</span></li>`;
    }).join('');
    this.el.legend.innerHTML = rows;
  }

  _drawMap(canvas, size) {
    const ctx = canvas.getContext('2d');
    const t = this.terrain;
    const img = ctx.createImageData(size, size);
    const n = new THREE.Vector3();
    const scale = size / WORLD_SIZE;

    for (let py = 0; py < size; py++) {
      const z = -HALF + (py + 0.5) / size * WORLD_SIZE;
      for (let px = 0; px < size; px++) {
        const x = -HALF + (px + 0.5) / size * WORLD_SIZE;
        const h = t.heightAt(x, z);
        t.normalAt(x, z, n);
        const light = clamp(0.52 + 0.6 * (n.x * -0.48 + n.y * 0.74 + n.z * -0.47), 0.3, 1.22);
        const rockMix = smoothstep(0.8, 0.58, n.y);

        let r = 224, g = 232, b = 242;
        r += (126 - r) * rockMix;
        g += (122 - g) * rockMix;
        b += (120 - b) * rockMix;

        const piste = t.pisteAt(x, z);
        const forest = smoothstep(890, 745, h) * (1 - clamp(piste * 2.4, 0, 1)) * 0.62;
        r += (58 - r) * forest;
        g += (92 - g) * forest;
        b += (72 - b) * forest;

        if (h < 323.5) {
          r = 158; g = 196; b = 218;
        }

        r *= light; g *= light; b *= light;

        const p = (py * size + px) * 4;
        img.data[p] = clamp(r, 0, 255);
        img.data[p + 1] = clamp(g, 0, 255);
        img.data[p + 2] = clamp(b, 0, 255);
        img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const toPx = (x, z) => [ (x + HALF) * scale, (z + HALF) * scale ];

    // piste casing + colour
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const run of this.terrain.runs) {
      const pts = run.samples;
      if (!pts.length) continue;
      const trace = () => {
        ctx.beginPath();
        const [sx, sy] = toPx(pts[0][0], pts[0][1]);
        ctx.moveTo(sx, sy);
        for (let i = 1; i < pts.length; i++) {
          const [x, y] = toPx(pts[i][0], pts[i][1]);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = Math.max(2.2, run.width * scale + size * 0.004);
      trace();
      ctx.strokeStyle = run.color;
      ctx.lineWidth = Math.max(1.4, run.width * scale);
      trace();
    }

    // village: a warm cluster of chalets on the flat, with its streets
    {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of VILLAGE_SPOTS) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      const [vx0, vy0] = toPx(minX - 46, minZ - 46);
      const [vx1, vy1] = toPx(maxX + 46, maxZ + 46);
      ctx.fillStyle = 'rgba(255, 226, 186, 0.16)';
      ctx.strokeStyle = 'rgba(214, 164, 104, 0.46)';
      ctx.lineWidth = Math.max(1, size * 0.002);
      ctx.beginPath();
      ctx.ellipse(
        (vx0 + vx1) / 2, (vy0 + vy1) / 2,
        (vx1 - vx0) / 2, (vy1 - vy0) / 2, 0, 0, Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();

      // tiny chalet roofs, so the village reads as buildings, not a blob
      for (const [x, z, rot, s] of VILLAGE_SPOTS) {
        const [hx, hz] = toPx(x, z);
        ctx.save();
        ctx.translate(hx, hz);
        ctx.rotate(-rot);
        const w = Math.max(2.2, 9 * s * scale);
        ctx.fillStyle = '#7a5236';
        ctx.fillRect(-w, -w * 0.5, w * 2, w);
        ctx.fillStyle = '#eef5fb';
        ctx.beginPath();
        ctx.moveTo(-w, -w * 0.5);
        ctx.lineTo(0, -w * 0.5 - w * 0.55);
        ctx.lineTo(w, -w * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // the church tower stands out from the chalets
      const [cx, cz] = toPx(196, 1032);
      const cw = Math.max(2.4, 13 * scale);
      ctx.fillStyle = '#e8ecef';
      ctx.fillRect(cx - cw * 0.4, cz - cw * 0.4, cw * 0.8, cw * 0.8);
      ctx.fillStyle = '#556d80';
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.5, cz - cw * 0.4);
      ctx.lineTo(cx, cz - cw * 1.3);
      ctx.lineTo(cx + cw * 0.5, cz - cw * 0.4);
      ctx.closePath();
      ctx.fill();

      if (size >= 500) {
        ctx.font = `700 ${Math.round(size * 0.0125)}px ${FONT}`;
        ctx.lineWidth = Math.max(2, size * 0.005);
        ctx.strokeStyle = 'rgba(255,255,255,0.88)';
        ctx.fillStyle = 'rgba(102, 66, 36, 0.9)';
        ctx.textAlign = 'center';
        const label = 'DORF';
        ctx.strokeText(label, (vx0 + vx1) / 2, vy1 + size * 0.028);
        ctx.fillText(label, (vx0 + vx1) / 2, vy1 + size * 0.028);
      }
    }

    // the frozen lake: a pale mirror below the west runs
    {
      const [lx, ly] = toPx(-430, 1150);
      const rx = 275 * scale;
      const ry = 205 * scale;
      ctx.save();
      ctx.fillStyle = 'rgba(194, 226, 243, 0.92)';
      ctx.strokeStyle = 'rgba(255,255,255,0.94)';
      ctx.lineWidth = Math.max(1.5, size * 0.0026);
      ctx.beginPath();
      ctx.ellipse(lx, ly, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // two long wind cracks across the ice
      ctx.strokeStyle = 'rgba(142, 181, 207, 0.6)';
      ctx.lineWidth = Math.max(1, size * 0.0015);
      for (const a of [-0.55, 0.42]) {
        ctx.beginPath();
        ctx.ellipse(lx, ly, rx * 0.55, ry * 0.55, a, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (size >= 500) {
        ctx.font = `700 ${Math.round(size * 0.013)}px ${FONT}`;
        ctx.lineWidth = Math.max(2, size * 0.005);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.fillStyle = 'rgba(74, 128, 158, 0.95)';
        ctx.textAlign = 'center';
        ctx.fillText('SEE', lx, ly + size * 0.005);
      }
      ctx.restore();
    }

    // lifts: a soft glow under a dark cable, so the whole lift network
    // reads clearly on both the resort map and the minimap
    ctx.lineCap = 'round';
    for (const lift of LIFTS) {
      const [ax, ay] = toPx(lift.a[0], lift.a[1]);
      const [bx, by] = toPx(lift.b[0], lift.b[1]);
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = Math.max(3, size * 0.0075);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(24,36,48,0.9)';
      ctx.lineWidth = Math.max(1.4, size * 0.0034);
      ctx.setLineDash([size * 0.013, size * 0.009]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // the stations where the lines meet, once each
    const seen = new Set();
    for (const lift of LIFTS) {
      for (const end of [lift.a, lift.b]) {
        const key = Math.round(end[0]) + ',' + Math.round(end[1]);
        if (seen.has(key)) continue;
        seen.add(key);
        const [x, y] = toPx(end[0], end[1]);
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x, y, Math.max(3.2, size * 0.0085), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = lift.color;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(2, size * 0.0055), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // north mark
    ctx.fillStyle = 'rgba(18,28,40,0.78)';
    ctx.font = `600 ${Math.max(9, Math.round(size * 0.038))}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('N', size * 0.5, size * 0.062);
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.012);
    ctx.lineTo(size * 0.5 - size * 0.012, size * 0.03);
    ctx.lineTo(size * 0.5 + size * 0.012, size * 0.03);
    ctx.closePath();
    ctx.fill();

    // ---- trail labels, lift labels, stations and the beginner area ----
    if (size >= 500) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < this.terrain.runs.length; i++) {
        const run = this.terrain.runs[i];
        const pts = run.samples;
        if (!pts || pts.length < 10) continue;
        const idx = clamp(Math.round((pts.length - 1) * (0.34 + 0.2 * (i % 3))), 1, pts.length - 3);
        const a = pts[idx];
        const b = pts[idx + 2];
        const [x, y] = toPx(a[0], a[1]);
        let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.font = `700 ${Math.round(size * 0.0155)}px ${FONT}`;
        ctx.lineWidth = Math.max(2, size * 0.006);
        ctx.strokeStyle = 'rgba(8,16,26,0.78)';
        ctx.strokeText(run.name, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(run.name, 0, 0);
        ctx.restore();
      }

      for (const lift of LIFTS) {
        const [ax, ay] = toPx(lift.a[0], lift.a[1]);
        const [bx, by] = toPx(lift.b[0], lift.b[1]);
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        let ang = Math.atan2(by - ay, bx - ax);
        if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
        ctx.save();
        ctx.translate(mx, my - size * 0.012);
        ctx.rotate(ang);
        ctx.font = `700 ${Math.round(size * 0.0125)}px ${FONT}`;
        ctx.lineWidth = Math.max(2, size * 0.005);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.strokeText(lift.name.toUpperCase(), 0, 0);
        ctx.fillStyle = 'rgba(18,28,40,0.82)';
        ctx.fillText(lift.name.toUpperCase(), 0, 0);
        ctx.restore();
      }

      ctx.font = `700 ${Math.round(size * 0.012)}px ${FONT}`;
      const labels = [
        [304, 998, 'TALSTATION', 12, 16],
        [-20, -230, 'SATTEL', 12, -14],
        [-80, -900, 'GIPFEL', 14, -12],
      ];
      for (const [x, z, text, ox, oy] of labels) {
        const [px, py] = toPx(x, z);
        ctx.lineWidth = Math.max(2, size * 0.005);
        ctx.strokeStyle = 'rgba(255,255,255,0.88)';
        ctx.strokeText(text, px + ox, py + oy);
        ctx.fillStyle = 'rgba(18,28,40,0.8)';
        ctx.fillText(text, px + ox, py + oy);
      }

      const alt = (x, z) => Math.round(t.heightAt(x, z) + 1070).toLocaleString('en-US');
      ctx.font = `600 ${Math.round(size * 0.0105)}px ${FONT}`;
      ctx.fillStyle = 'rgba(18,28,40,0.62)';
      ctx.fillText(`GIPFEL ${alt(-140, -1050)} m`, size * 0.19, size * 0.12);
      ctx.fillText(`TAL ${alt(210, 1040)} m`, size * 0.65, size * 0.9);
      ctx.fillText('EXPERT TERRAIN', size * 0.16, size * 0.18);

      const green = this.terrain.runs.find((r) => r.id === 'waldweg');
      if (green) {
        const pts = green.samples;
        const i0 = Math.round((pts.length - 1) * 0.7);
        const i1 = pts.length - 2;
        ctx.save();
        ctx.strokeStyle = 'rgba(110,232,148,0.95)';
        ctx.lineWidth = Math.max(3, size * 0.009);
        ctx.setLineDash([size * 0.012, size * 0.008]);
        ctx.beginPath();
        const [sx, sy] = toPx(pts[i0][0], pts[i0][1]);
        ctx.moveTo(sx, sy);
        for (let i = i0 + 1; i <= i1; i++) {
          const [x, y] = toPx(pts[i][0], pts[i][1]);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        const [bx, by] = toPx(pts[i1][0], pts[i1][1]);
        ctx.font = `700 ${Math.round(size * 0.0125)}px ${FONT}`;
        ctx.lineWidth = Math.max(2, size * 0.005);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.strokeText('BEGINNER AREA', bx - 8, by - 22);
        ctx.fillStyle = 'rgba(32,120,62,0.9)';
        ctx.fillText('BEGINNER AREA', bx - 8, by - 22);
        ctx.restore();
      }

      const px500 = 500 / WORLD_SIZE * size;
      ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(18,28,40,0.68)';
      ctx.lineWidth = Math.max(2, size * 0.004);
      ctx.beginPath();
      ctx.moveTo(size * 0.05, size * 0.94);
      ctx.lineTo(size * 0.05 + px500, size * 0.94);
      ctx.moveTo(size * 0.05, size * 0.935);
      ctx.lineTo(size * 0.05, size * 0.945);
      ctx.moveTo(size * 0.05 + px500, size * 0.935);
      ctx.lineTo(size * 0.05 + px500, size * 0.945);
      ctx.stroke();
      ctx.font = `600 ${Math.round(size * 0.0115)}px ${FONT}`;
      ctx.fillStyle = 'rgba(18,28,40,0.66)';
      ctx.fillText('500 m', size * 0.05, size * 0.912);
    }
  }

  _drawPlayer() {
    const size = this.mini.width;
    const ctx = this.miniCtx;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.mapBase, 0, 0);
    const p = this.skier.pos;
    const x = (p.x + HALF) / WORLD_SIZE * size;
    const y = (p.z + HALF) / WORLD_SIZE * size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI - this.skier.heading);
    ctx.fillStyle = this.skier.crashed ? '#ff4b3a' : '#ff5a3c';
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = Math.max(1.5, size * 0.006);
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.022);
    ctx.lineTo(size * 0.013, size * 0.014);
    ctx.lineTo(0, size * 0.006);
    ctx.lineTo(-size * 0.013, size * 0.014);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawPlayerOn(ctx, size) {
    const p = this.skier.pos;
    const x = (p.x + HALF) / WORLD_SIZE * size;
    const y = (p.z + HALF) / WORLD_SIZE * size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI - this.skier.heading);
    ctx.fillStyle = this.skier.crashed ? '#ff4b3a' : '#ff5a3c';
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = Math.max(2, size * 0.005);
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.018);
    ctx.lineTo(size * 0.011, size * 0.012);
    ctx.lineTo(0, size * 0.005);
    ctx.lineTo(-size * 0.011, size * 0.012);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(x, y, Math.max(4, size * 0.014), 0, Math.PI * 2);
    ctx.strokeStyle = this.skier.crashed ? 'rgba(255,75,58,0.5)' : 'rgba(255,90,60,0.4)';
    ctx.lineWidth = Math.max(2, size * 0.004);
    ctx.stroke();
  }

  _copyBigMap() {
    if (!this.bigCtx || !this.bigBase) return;
    this.bigCtx.clearRect(0, 0, 760, 760);
    this.bigCtx.drawImage(this.bigBase, 0, 0);
    this._drawPlayerOn(this.bigCtx, 760);
  }

  setBigMapOpen(open) {
    this.bigOpen = !!open;
    if (this.bigOpen) {
      this.bigTimer = 1;
      this._copyBigMap();
    }
  }

  setRunChip(run) {
    const chip = this.el.runChip;
    if (!chip) return;
    const meta = document.getElementById('run-meta');
    if (!run) {
      chip.style.background = '#c98a2e';
      chip.style.color = '#171b21';
      this.el.runName.textContent = 'Off-piste';
      if (meta) meta.textContent = 'OFF-PISTE · UNMARKED';
      return;
    }
    chip.style.background = run.color;
    chip.style.color = '#fff';
    this.el.runName.textContent = run.name;
    if (meta) {
      meta.textContent =
        `${DIFF_TITLE[run.diff]} · ${run.groomed ? 'GROOMED' : 'NATURAL SNOW'}`;
    }
  }

  update(dt) {
    this._drawPlayer();
    this.timer += dt;
    this.runTimer += dt;
    if (this.timer < 0.07) return;
    this.timer = 0;

    const s = this.skier;
    this.el.speed.textContent = String(Math.round(s.speedKmh));
    this.el.altitude.textContent = s.altitude.toLocaleString('en-US');

    let bearing = Math.atan2(Math.sin(s.heading), -Math.cos(s.heading)) * 180 / Math.PI;
    bearing = (bearing + 360) % 360;
    this.el.bearing.textContent = Math.round(bearing) + '\u00b0';
    this.el.compass.textContent = COMPASS[Math.round(bearing / 45) % 8];

    if (this.runTimer > 0.3) {
      this.runTimer = 0;
      const info = this.terrain.runInfoAt(s.pos.x, s.pos.z);
      if (info) {
        if (!this.current || this.current.id !== info.run.id) {
          this.current = info.run;
          this.setRunChip(info.run);
        }
      } else if (this.current) {
        this.current = null;
        this.setRunChip(null);
      }
    }

    if (this.bigOpen) {
      this.bigTimer += dt;
      if (this.bigTimer > 0.1) {
        this.bigTimer = 0;
        this._copyBigMap();
      }
    }
  }

  show() { this.el.hud.classList.remove('hidden'); }
  hide() { this.el.hud.classList.add('hidden'); }
}
