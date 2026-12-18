// Ski World — landmarks above the pistes: the summit cross and viewpoints.
//
// The trail furniture (boundary poles, ropes, trailhead boards, difficulty
// markers, lift stations) lives in src/trailmarkers.js and src/lifts/. This
// file adds the two things that make the mountain's silhouette and its views
// readable from far away:
//
//   summit    a wooden cross on the highest point, with the altitude board
//             below it — the classic alpine summit marker, visible from the
//             village as a tiny dot against the sky.
//   vistas    two viewpoints on the ridges: a bench turned out toward the
//             valley, a snow drift banked against it, and a framed board.
//
// Nothing here is physical: the crosswalk is drawn, not collided with.

import * as THREE from '../vendor/three.module.js';

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class PisteMarkers {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
  }

  build() {
    this._summit();
    this._viewpoints();
  }

  /* -------------------------------------------------------------- summit */

  _summit() {
    const t = this.terrain;
    let best = { x: -140, z: -1050, h: -Infinity };
    for (let z = -1500; z <= -500; z += 20) {
      for (let x = -700; x <= 300; x += 20) {
        const h = t.heightAt(x, z);
        if (h > best.h) best = { x, z, h };
      }
    }

    const y = t.heightAt(best.x, best.z);
    const group = new THREE.Group();
    group.position.set(best.x, y, best.z);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3a3129, roughness: 0.85 });
    const vertical = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.4, 0.22), woodMat);
    vertical.position.y = 1.7;
    vertical.castShadow = true;
    group.add(vertical);

    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.2, 0.2), woodMat);
    crossbar.position.y = 2.55;
    crossbar.castShadow = true;
    group.add(crossbar);

    // snow on the arms
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xedf4fa, roughness: 0.9 });
    const capV = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.3), snowMat);
    capV.position.y = 3.42;
    group.add(capV);

    // a little cairn around the foot
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x746f68, roughness: 0.95, flatShading: true });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const r = 0.9 + Math.random() * 0.4;
      const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28 + Math.random() * 0.2, 0), stoneMat);
      stone.position.set(Math.cos(a) * r, 0.18, Math.sin(a) * r);
      stone.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      stone.scale.y = 0.7;
      stone.castShadow = true;
      group.add(stone);
    }

    const altitude = Math.round(1070 + y);
    const texture = canvasTexture(512, 176, (ctx, w, h) => {
      ctx.fillStyle = '#111b26';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = '#f4f9fe';
      ctx.font = '700 46px -apple-system, "SF Pro Display", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GIPFEL', w / 2, 70);
      ctx.fillStyle = 'rgba(198,222,242,0.9)';
      ctx.font = '600 34px -apple-system, "SF Pro Text", sans-serif';
      ctx.fillText(`${altitude.toLocaleString('en-US')} M`, w / 2, 124);
    });
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.76),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
    );
    board.position.set(0, 2.9, 0.7);
    group.add(board);

    // face the board down the main valley, toward the village
    group.rotation.y = 0;
    this.scene.add(group);
  }

  /* ----------------------------------------------------------- viewpoints */

  _bench(x, z, yaw, label) {
    const t = this.terrain;
    const y = t.heightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = yaw;

    const wood = new THREE.MeshStandardMaterial({ color: 0x6d5136, roughness: 0.85 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.55), wood);
    seat.position.y = 0.58;
    seat.castShadow = true;
    group.add(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 0.1), wood);
    back.position.set(0, 0.9, -0.24);
    back.castShadow = true;
    group.add(back);

    for (const sx of [-0.95, 0.95]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.58, 0.5), wood);
      leg.position.set(sx, 0.29, 0);
      group.add(leg);
    }

    // small sign beside the bench
    const texture = canvasTexture(420, 150, (ctx, w, h) => {
      ctx.fillStyle = '#12202b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 3;
      ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = '#f3f9fe';
      ctx.font = '700 34px -apple-system, "SF Pro Display", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, w / 2, 62);
      ctx.fillStyle = 'rgba(190,216,238,0.85)';
      ctx.font = '600 22px -apple-system, "SF Pro Text", sans-serif';
      ctx.fillText('AUSSICHTSPUNKT', w / 2, 110);
    });
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.07, 1.4, 5),
      new THREE.MeshStandardMaterial({ color: 0x6b757e, roughness: 0.6, metalness: 0.4 })
    );
    post.position.set(1.7, 0.7, 0);
    group.add(post);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 0.5),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide })
    );
    board.position.set(1.7, 1.55, 0);
    group.add(board);

    // a low snow drift banked against the bench
    const drift = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.4, 1),
      new THREE.MeshStandardMaterial({ color: 0xe8f2fa, roughness: 0.95, flatShading: true })
    );
    drift.position.set(0, 0.02, -0.6);
    drift.scale.set(1.4, 0.28, 0.6);
    drift.receiveShadow = true;
    group.add(drift);

    this.scene.add(group);
    return group;
  }

  _viewpoints() {
    const t = this.terrain;
    const spots = [
      { x: -840, z: -300, yaw: -1.2, label: 'WESTGRAT' },
      { x: 560, z: -520, yaw: 2.1, label: 'OSTGRAT' },
    ];
    for (const s of spots) {
      const y = t.heightAt(s.x, s.z);
      if (y < 700) continue;
      this._bench(s.x, s.z, s.yaw, s.label);
    }
  }
}
