// Procedural textures for the sky furniture: cumulus puffs, valley mist and the
// soft blobs the weather is made of. Drawn once into canvases, then uploaded as
// textures, so the project ships no image files.

import * as THREE from 'three';

function canvas(size) {
  const element = document.createElement('canvas');
  element.width = size;
  element.height = size;
  return element;
}

function finish(element) {
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/// A soft round puff: the building block of both cloud and mist sprites.
function puff(ctx, x, y, radius, alpha) {
  const gradient = ctx.createRadialGradient(x, y, radius * 0.05, x, y, radius);
  gradient.addColorStop(0, `rgba(255,255,255,${alpha})`);
  gradient.addColorStop(0.45, `rgba(255,255,255,${alpha * 0.62})`);
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/// A cumulus cloud: a cluster of overlapping puffs with a flat-ish base and a
/// lumpier top, which is what makes it read as a cloud rather than a blob.
export function cloudTexture() {
  const size = 256;
  const element = canvas(size);
  const ctx = element.getContext('2d');
  const cx = size * 0.5;
  const base = size * 0.63;

  // Base: a wide, very soft slab.
  ctx.save();
  ctx.translate(cx, base);
  ctx.scale(1, 0.32);
  puff(ctx, 0, 0, size * 0.34, 0.5);
  ctx.restore();

  // Body: overlapping puffs, denser in the middle, higher toward the centre.
  for (let i = 0; i < 26; i++) {
    const t = Math.random();
    const offset = (t - 0.5) * 2;
    const x = cx + offset * size * 0.3 + (Math.random() - 0.5) * size * 0.08;
    const dome = Math.cos(offset * Math.PI * 0.5);
    const y = base - Math.random() * size * 0.2 * dome - size * 0.03;
    const radius = size * (0.08 + Math.random() * 0.12) * (0.7 + 0.5 * dome);
    puff(ctx, x, y, radius, 0.28 + Math.random() * 0.2);
  }

  // Top highlight, so the sunlit side has somewhere to catch the eye.
  puff(ctx, cx - size * 0.02, base - size * 0.16, size * 0.19, 0.22);

  return finish(element);
}

/// A fog bank: one wide, soft, low-contrast blob.
export function fogTexture() {
  const size = 256;
  const element = canvas(size);
  const ctx = element.getContext('2d');

  // Wide and soft, with a slightly denser band through the middle.
  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  ctx.scale(1, 0.55);
  puff(ctx, 0, 0, size * 0.46, 0.55);
  ctx.restore();
  puff(ctx, size * 0.5, size * 0.52, size * 0.3, 0.34);
  puff(ctx, size * 0.34, size * 0.47, size * 0.18, 0.22);
  puff(ctx, size * 0.66, size * 0.5, size * 0.2, 0.2);

  return finish(element);
}
