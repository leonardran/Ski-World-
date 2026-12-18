// Ski World — canvas signage for the lifts: coloured boards with the line
// name, the station and where the ride goes.

import * as THREE from '../../vendor/three.module.js';

function hex(color) {
  return '#' + color.toString(16).padStart(6, '0');
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth, size, weight = 700) {
  let s = size;
  for (; s > 8; s -= 2) {
    ctx.font = `${weight} ${s}px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
  }
  return s;
}

export function makeSignTexture({ title, subtitle, detail, color = 0x2b3138, accent = '#ffffff', vertical = false }) {
  const canvas = document.createElement('canvas');
  canvas.width = vertical ? 768 : 1024;
  canvas.height = vertical ? 1280 : 320;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const bg = hex(color);

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // A darker band and a thin accent rule give the board some depth.
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  if (vertical) ctx.fillRect(0, H * 0.72, W, H * 0.28);
  else ctx.fillRect(0, H * 0.66, W, H * 0.34);
  ctx.fillStyle = accent;
  if (vertical) ctx.fillRect(0, 0, W, H * 0.022);
  else ctx.fillRect(0, 0, W, H * 0.05);

  ctx.fillStyle = accent;
  ctx.textBaseline = 'middle';

  if (vertical) {
    ctx.textAlign = 'left';
    const pad = W * 0.09;
    let y = H * 0.11;
    ctx.globalAlpha = 0.75;
    const kickerSize = fitText(ctx, 'SKI WORLD', W - pad * 2, W * 0.055, 600);
    ctx.font = `600 ${kickerSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText('SKI WORLD', pad, y);
    ctx.globalAlpha = 1;

    y += H * 0.06;
    const titleSize = fitText(ctx, title, W - pad * 2, W * 0.13, 800);
    ctx.font = `800 ${titleSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    wrapText(ctx, title, pad, y, W - pad * 2, titleSize * 1.05, 2);

    y = H * 0.47;
    ctx.globalAlpha = 0.92;
    const subSize = fitText(ctx, subtitle, W - pad * 2, W * 0.052, 600);
    ctx.font = `600 ${subSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    wrapText(ctx, subtitle, pad, y, W - pad * 2, subSize * 1.25, 2);

    y = H * 0.8;
    ctx.globalAlpha = 0.85;
    const detailSize = fitText(ctx, detail, W - pad * 2, W * 0.036, 500);
    ctx.font = `500 ${detailSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    wrapText(ctx, detail, pad, y, W - pad * 2, detailSize * 1.3, 3);
    ctx.globalAlpha = 1;

    // Arrow pointing up the line.
    ctx.strokeStyle = accent;
    ctx.lineWidth = W * 0.018;
    ctx.beginPath();
    ctx.moveTo(W - pad, H * 0.88);
    ctx.lineTo(W - pad - W * 0.11, H * 0.88);
    ctx.moveTo(W - pad - W * 0.07, H * 0.88 - H * 0.018);
    ctx.lineTo(W - pad - W * 0.11, H * 0.88);
    ctx.lineTo(W - pad - W * 0.07, H * 0.88 + H * 0.018);
    ctx.stroke();
  } else {
    ctx.textAlign = 'left';
    const pad = W * 0.032;
    ctx.globalAlpha = 0.8;
    const kickerSize = fitText(ctx, 'SKI WORLD · LIFT NETWORK', W * 0.4, 22, 600);
    ctx.font = `600 ${kickerSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText('SKI WORLD · LIFT NETWORK', pad, H * 0.15);
    ctx.globalAlpha = 1;

    const titleSize = fitText(ctx, title, W * 0.46, 96, 800);
    ctx.font = `800 ${titleSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(title, pad, H * 0.4);

    ctx.globalAlpha = 0.95;
    const subSize = fitText(ctx, subtitle, W * 0.46, 44, 600);
    ctx.font = `600 ${subSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(subtitle, pad, H * 0.61);

    ctx.globalAlpha = 0.82;
    const ds = fitText(ctx, detail, W * 0.46, 27, 500);
    ctx.font = `500 ${ds}px -apple-system, BlinkMacSystemFont, sans-serif`;
    wrapText(ctx, detail, pad, H * 0.74, W * 0.46, ds * 1.2, 2);

    // Cabin diagram on the right: the seats of the line.
    const cx = W * 0.78;
    const cy = H * 0.38;
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(cx, cy, H * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    roundRect(ctx, cx - W * 0.075, cy - H * 0.12, W * 0.15, H * 0.24, 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - H * 0.12);
    ctx.lineTo(cx, cy + H * 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - W * 0.075, cy);
    ctx.lineTo(cx + W * 0.075, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - H * 0.12);
    ctx.lineTo(cx, cy - H * 0.26);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '';
  let lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      line = words[i];
      y += lineHeight;
      lines++;
      if (lines >= maxLines - 1 && i < words.length - 1) {
        let rest = line;
        for (let j = i + 1; j < words.length; j++) rest += ' ' + words[j];
        ctx.fillText(ellipsis(ctx, rest, maxWidth), x, y);
        return;
      }
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, y);
}

function ellipsis(ctx, text, maxWidth) {
  let t = text;
  while (t.length > 3 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
  return t + '…';
}
