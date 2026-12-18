// Clouds with volume: a field of big, soft sprites drifting above the range,
// thickening as the cloud cover rises.
//
// The sky dome already paints the flat cloud layer overhead. These sprites are
// what that layer has that a shader cannot: parallax. They slide past the
// summits as the wind carries them, and in a storm they close down around the
// peaks until the mountain is a silhouette.

import * as THREE from 'three';
import { cloudTexture } from './textures.js';

const COUNT = 58;
const FIELD = 5600; // metres across, centred on the camera

const wrap = (value, centre, range) => {
  const half = range / 2;
  return centre + ((((value - centre + half) % range) + range) % range) - half;
};

export class Clouds {
  constructor(scene) {
    this.texture = cloudTexture();
    this.clouds = [];

    const group = new THREE.Group();
    group.name = 'clouds';

    for (let i = 0; i < COUNT; i++) {
      const material = new THREE.SpriteMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
        opacity: 0,
        color: 0xffffff,
      });
      const sprite = new THREE.Sprite(material);
      const width = 700 + Math.random() * 800;
      sprite.scale.set(width, width * (0.3 + Math.random() * 0.15), 1);

      const cloud = {
        sprite,
        strength: 0.3 + Math.random() * 0.5,
        drift: 0.5 + Math.random() * 0.6,
        baseY: 1550 + Math.random() * 900,
        phase: Math.random() * Math.PI * 2,
      };

      sprite.position.set(
        (Math.random() - 0.5) * FIELD,
        cloud.baseY,
        (Math.random() - 0.5) * FIELD,
      );
      this.clouds.push(cloud);
      group.add(sprite);
    }

    this.group = group;
    scene.add(group);
    this.time = 0;
  }

  update(dt, weather, palette, camera) {
    this.time += dt;
    const cover = THREE.MathUtils.smoothstep(weather.cloudCover, 0.05, 0.8);
    const baseOpacity = cover * 0.72;
    const windX = Number.isFinite(weather.windX) ? weather.windX : 0;
    const windZ = Number.isFinite(weather.windZ) ? weather.windZ : 0;
    const windSpeed = Number.isFinite(weather.windSpeed) ? weather.windSpeed : 0;
    const speed = windSpeed * 0.55;

    for (const cloud of this.clouds) {
      const position = cloud.sprite.position;
      position.x += windX * speed * cloud.drift * dt;
      position.z += windZ * speed * cloud.drift * dt;

      // Keep the field centred on the camera without ever letting a cloud pop
      // in view: wrapping happens at the edge of a 5.6 km field.
      position.x = wrap(position.x, camera.position.x, FIELD);
      position.z = wrap(position.z, camera.position.z, FIELD);
      position.y = cloud.baseY + Math.sin(this.time * 0.05 + cloud.phase) * 35;

      // A cloud that drifts over the camera fills the whole sky, so it fades
      // out as it comes close and only reads as cloud at a distance.
      const distance = position.distanceTo(camera.position);
      const nearFade = THREE.MathUtils.smoothstep(distance, 600, 1700);

      const material = cloud.sprite.material;
      material.opacity = baseOpacity * cloud.strength * nearFade;
      material.color.copy(palette.cloudLit);
    }
  }
}
