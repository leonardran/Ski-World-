// Fog banks: the low mist that fills the valley at dawn, rolls through the
// trees after a storm, and turns the lower pistes white while the summits stay
// in the sun.
//
// The terrain shader carries the body of the fog — its height falloff is what
// makes the valley read as a lake of cloud from above. These sprites are the
// visible banks themselves, drifting through it, so the fog has shape and
// movement rather than being uniformly thick.

import * as THREE from 'three';
import { fogTexture } from './textures.js';
import { terrainHeight } from './height.js';

const COUNT = 120;
const FIELD = 3200;
const VALLEY_CEILING = 330; // only valleys below this altitude collect fog

export class FogBanks {
  constructor(scene) {
    this.texture = fogTexture();
    this.banks = [];

    const group = new THREE.Group();
    group.name = 'fog-banks';

    for (let i = 0; i < COUNT; i++) {
      const material = new THREE.SpriteMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
        opacity: 0,
        color: 0xffffff,
      });
      const sprite = new THREE.Sprite(material);
      const width = 280 + Math.random() * 440;
      sprite.scale.set(width, width * (0.3 + Math.random() * 0.2), 1);

      const bank = {
        sprite,
        strength: 0.45 + Math.random() * 0.55,
        drift: 0.4 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
      };
      this._place(bank, null);
      this.banks.push(bank);
      group.add(sprite);
    }

    this.group = group;
    scene.add(group);
    this.time = 0;
  }

  /// Drops a bank into a random valley floor position around the camera.
  _place(bank, camera) {
    const centerX = camera ? camera.position.x : 0;
    const centerZ = camera ? camera.position.z : 0;

    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 80 + Math.random() * (FIELD * 0.45);
      const x = centerX + Math.cos(angle) * radius;
      const z = centerZ + Math.sin(angle) * radius;
      const ground = terrainHeight(x, z);
      if (ground < VALLEY_CEILING) {
        bank.sprite.position.set(x, ground + 22 + Math.random() * 85, z);
        return;
      }
    }

    // No valley in reach: sit low and let the weather decide whether it shows.
    bank.sprite.position.set(
      centerX + (Math.random() - 0.5) * 400,
      terrainHeight(centerX, centerZ) + 30,
      centerZ + (Math.random() - 0.5) * 400,
    );
  }

  update(dt, weather, palette, camera) {
    this.time += dt;
    const strength = Number.isFinite(weather.fogBank) ? weather.fogBank : 0;
    const windX = Number.isFinite(weather.windX) ? weather.windX : 0;
    const windZ = Number.isFinite(weather.windZ) ? weather.windZ : 0;
    const windSpeed = Number.isFinite(weather.windSpeed) ? weather.windSpeed : 0;
    const speed = 1.4 + windSpeed * 0.45;

    for (const bank of this.banks) {
      const position = bank.sprite.position;

      // Fog creeps: even in still air a bank drifts through the valley, which
      // is what makes it read as rolling rather than hanging.
      position.x += (windX * speed + 0.35) * bank.drift * dt;
      position.z += (windZ * speed + 0.2 * Math.sin(this.time * 0.05 + bank.phase)) * bank.drift * dt;

      const dx = position.x - camera.position.x;
      const dz = position.z - camera.position.z;
      if (Math.hypot(dx, dz) > FIELD * 0.6) this._place(bank, camera);

      bank.sprite.material.opacity = strength * 0.13 * bank.strength;
      bank.sprite.material.color.copy(palette.fog);
    }
  }
}
