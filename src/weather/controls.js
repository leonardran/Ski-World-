// A free-flying viewpoint for looking at the weather.
//
// This build is about the sky, not about skiing, so the camera is a drone: drag
// to look around, WASD to fly, Q/E for altitude, Shift for speed. It stays a
// few metres above the ground and inside the heightfield, so you can drop into
// the valley fog and climb back above it.

import * as THREE from 'three';
import { terrainHeight, TERRAIN_HALF } from './height.js';

const BASE_SPEED = 85; // m/s
const FAST_SPEED = 260;
const LOOK_SPEED = 0.0026;

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

export class DroneControls {
  constructor(camera, domElement, { position, yaw, pitch }) {
    this.camera = camera;
    this.domElement = domElement;
    this.yaw = yaw;
    this.pitch = pitch;
    this.camera.position.copy(position);

    this.keys = new Set();
    this.dragging = false;
    this.pointerId = null;
    this.lastX = 0;
    this.lastY = 0;

    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._direction = new THREE.Vector3();

    domElement.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      this.dragging = true;
      this.pointerId = event.pointerId;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      domElement.setPointerCapture(event.pointerId);
      document.body.classList.add('dragging');
    });

    domElement.addEventListener('pointermove', (event) => {
      if (!this.dragging || event.pointerId !== this.pointerId) return;
      const dx = event.clientX - this.lastX;
      const dy = event.clientY - this.lastY;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      this.yaw -= dx * LOOK_SPEED;
      this.pitch = clamp(this.pitch - dy * LOOK_SPEED, -1.25, 1.25);
    });

    const release = (event) => {
      if (event.pointerId !== this.pointerId) return;
      this.dragging = false;
      this.pointerId = null;
      document.body.classList.remove('dragging');
    };
    domElement.addEventListener('pointerup', release);
    domElement.addEventListener('pointercancel', release);

    domElement.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this._advance(this._forwardVector(), -Math.sign(event.deltaY) * 55);
      },
      { passive: false },
    );

    window.addEventListener('keydown', (event) => {
      if (event.target instanceof HTMLInputElement) return;
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());

    this.apply();
  }

  _forwardVector() {
    return this._forward
      .set(Math.sin(this.yaw), 0, Math.cos(this.yaw))
      .normalize();
  }

  _advance(horizontal, amount) {
    const position = this.camera.position;
    position.x += horizontal.x * amount;
    position.z += horizontal.z * amount;
    this._constrain();
  }

  update(dt) {
    const keys = this.keys;
    const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? FAST_SPEED : BASE_SPEED) * dt;

    const forward = this._forwardVector();
    const right = this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const position = this.camera.position;

    let moving = false;
    if (keys.has('KeyW') || keys.has('ArrowUp')) {
      position.addScaledVector(forward, speed);
      moving = true;
    }
    if (keys.has('KeyS') || keys.has('ArrowDown')) {
      position.addScaledVector(forward, -speed);
      moving = true;
    }
    if (keys.has('KeyA') || keys.has('ArrowLeft')) {
      position.addScaledVector(right, -speed);
      moving = true;
    }
    if (keys.has('KeyD') || keys.has('ArrowRight')) {
      position.addScaledVector(right, speed);
      moving = true;
    }
    if (keys.has('KeyQ') || keys.has('ControlLeft')) position.y -= speed * 0.55;
    if (keys.has('KeyE') || keys.has('Space')) position.y += speed * 0.55;

    if (moving) this._constrain();
    this.apply();
  }

  _constrain() {
    const position = this.camera.position;
    const limit = TERRAIN_HALF - 80;
    position.x = clamp(position.x, -limit, limit);
    position.z = clamp(position.z, -limit, limit);
    const ground = terrainHeight(position.x, position.z);
    position.y = clamp(position.y, ground + 6, 2400);
  }

  apply() {
    const cosPitch = Math.cos(this.pitch);
    this._direction.set(
      Math.sin(this.yaw) * cosPitch,
      Math.sin(this.pitch),
      Math.cos(this.yaw) * cosPitch,
    );
    this.camera.lookAt(
      this.camera.position.x + this._direction.x,
      this.camera.position.y + this._direction.y,
      this.camera.position.z + this._direction.z,
    );
  }
}
