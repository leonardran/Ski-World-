// Ski World — the gondola and tram network.
//
// This is the mountain-wide lift system: four cableways, their stations and
// queues, the cabins running continuously on their loops, the riders who fill
// them, and the player's own journey from a queue into a cabin and off again
// somewhere else on the mountain. One update per frame moves every cabin,
// boards and unloads the queues, and hands the camera to the ride.

import * as THREE from '../../vendor/three.module.js';
import { LIFT_LINES } from './liftData.js';
import { makeCableway, buildTowerMeshes, buildCable } from './cableways.js';
import { makeChairway, buildChairTerminal, buildChairMidStation } from './chairways.js';
import { buildStation } from './stations.js';
import { buildCabin } from './cabins.js';
import { makePerson, randomPalette, PLAYER_PALETTE } from './people.js';

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

function loopDist(a, b, length) {
  const d = Math.abs(a - b) % length;
  return d > length / 2 ? length - d : d;
}

export class LiftNetwork {
  constructor(scene, terrain, skier) {
    this.scene = scene;
    this.terrain = terrain;
    this.skier = skier;
    this.cableways = [];
    this.cabins = [];
    this.walkers = [];
    this.stationList = [];
    this.time = 0;
    this.ui = null;
    this.stats = { boarded: 0, rides: 0, unloaded: 0 };
    this.player = {
      state: 'ski',
      station: null,
      line: null,
      cabin: null,
      rider: null,
      seatIndex: -1,
      view: 'outside',
      lookYaw: 0,
      lookPitch: 0,
      prompt: null,
      action: null,
      rideInfo: null,
      wait: 0,
    };
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.cameraSnap = true;
    // 1 = the printed timetable, 2 = twice the speed while riding.
    this.speedScale = 1;
    this.look = { dragging: false, id: null, x: 0, y: 0, idle: 0 };
    this._bindRideLook();
  }

  // Drag the mountain past the open chair (or the cabin window) to look
  // around: the camera orbits the rider, then eases back to the line of
  // travel. It is the one touch the ride needs, and it works with a mouse,
  // a trackpad or a finger.
  _bindRideLook() {
    const canvas = document.getElementById('gl');
    if (!canvas) return;
    const down = (e) => {
      if (this.player.state !== 'ride') return;
      if (this.player.view === 'inside') return;
      this.look.dragging = true;
      this.look.id = e.pointerId;
      this.look.x = e.clientX;
      this.look.y = e.clientY;
      this.look.idle = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { void err; }
    };
    const move = (e) => {
      if (!this.look.dragging || e.pointerId !== this.look.id) return;
      const dx = e.clientX - this.look.x;
      const dy = e.clientY - this.look.y;
      this.look.x = e.clientX;
      this.look.y = e.clientY;
      this.look.idle = 0;
      const p = this.player;
      p.lookYaw = Math.max(-2.4, Math.min(2.4, p.lookYaw - dx * 0.0045));
      p.lookPitch = Math.max(-0.45, Math.min(0.45, p.lookPitch - dy * 0.0035));
    };
    const up = (e) => {
      if (e.pointerId !== this.look.id) return;
      this.look.dragging = false;
      this.look.id = null;
      this.look.idle = 0;
    };
    canvas.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  build() {
    for (const line of LIFT_LINES) {
      const isChair = line.type === 'chair';
      const cableway = isChair
        ? makeChairway(line, this.terrain)
        : makeCableway(line, this.terrain);
      buildTowerMeshes(cableway, this.scene);
      buildCable(cableway, this.scene);
      cableway.cabins = [];

      for (const station of cableway.stations) {
        station.cableway = cableway;
        station.line = line;
        station.queue = [];
        station.spawnTimer = 0.8 + Math.random() * 2.2;
        if (isChair) {
          if (station.mid) {
            buildChairMidStation(cableway, station, this.terrain, this.scene);
          } else {
            const kind = station.platform.id === line.stations[line.stations.length - 1] ? 'top' : 'base';
            buildChairTerminal(cableway, station, this.terrain, this.scene, kind);
          }
        } else {
          buildStation(cableway, station, this.terrain, this.scene);
        }
        this.stationList.push(station);
      }

      for (let i = 0; i < line.cabins; i++) {
        const cabin = buildCabin(line);
        cabin.cableway = cableway;
        cabin.line = line;
        cabin.s = ((i / line.cabins) * cableway.loop.totalLength + 17 * i) % cableway.loop.totalLength;
        cabin.speed = 0;
        cabin.dwell = 0;
        cabin.previousStation = null;
        cabin._stationWindow = null;
        cabin._tramDwellStation = null;
        cabin._playerDock = 0;
        cabin.boardTimer = 0;
        this._placeCabin(cabin);
        this.scene.add(cabin.group);
        cableway.cabins.push(cabin);
        this.cabins.push(cabin);

        const next = this._nextStation(cableway, cabin);
        const startRiders = Math.floor(Math.random() * (isChair ? 4 : 3));
        for (let k = 0; k < startRiders; k++) {
          const seat = cabin.freeSeat();
          if (seat < 0) break;
          this._seatRider(cabin, seat, null, next ? next.platform.id : line.stations[1]);
        }
      }

      this.cableways.push(cableway);
    }
  }

  /* --------------------------------------------------------------- cabins */

  _placeCabin(cabin) {
    const p = cabin.cableway.loop.sample(cabin.s);
    cabin.group.position.set(p.pos.x, p.pos.y - cabin.spec.hanger, p.pos.z);
    const yaw = Math.atan2(p.tangent.x, p.tangent.z);
    // An open chair sways a little on the hanger as it runs; the cabins do
    // not. The player's camera rides with it.
    const sway = cabin.spec.type === 'chair'
      ? Math.sin(this.time * 1.55 + cabin.s * 0.06) * 0.018
      : 0;
    cabin.group.rotation.set(sway * 0.6, yaw, sway);
    cabin.tangent = p.tangent;
    cabin.cablePos = p.pos;

    // Keep the altimeter, the compass and the minimap with the player on the
    // chair, not back at the platform they left.
    if (this.player && this.player.cabin === cabin) {
      this.skier.pos.set(p.pos.x, p.pos.y - cabin.spec.hanger, p.pos.z);
      this.skier.heading = yaw;
    }
  }

  _seatRider(cabin, seatIndex, palette, destination) {
    const seat = cabin.spec.seats[seatIndex];
    if (!seat) return null;
    const mesh = makePerson({ palette: palette || randomPalette(), seated: true });
    mesh.position.set(seat.x, seat.y, seat.z);
    mesh.rotation.y = seat.rotY;
    if (seat.standing) mesh.position.y = 0.12;
    cabin.group.add(mesh);
    const rider = { mesh, seatIndex, destination, cabin, isPlayer: false };
    cabin.riders.push(rider);
    cabin.seatOccupied[seatIndex] = rider;
    return rider;
  }

  _removeRider(cabin, rider, station) {
    const i = cabin.riders.indexOf(rider);
    if (i >= 0) cabin.riders.splice(i, 1);
    if (rider.seatIndex >= 0) cabin.seatOccupied[rider.seatIndex] = null;
    cabin.group.remove(rider.mesh);
    this.stats.unloaded++;
    if (!station) return;
    const mesh = makePerson({ skis: true });
    const start = cabin.group.position;
    mesh.position.set(start.x, station.exitPoint.y + 0.05, start.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(mesh);

    // They step off, walk clear of the platform and ski away down the fall
    // line rather than vanish at the gate.
    const exit = station.exitPoint;
    const gx = this.terrain.heightAt(exit.x + 3, exit.z) - this.terrain.heightAt(exit.x - 3, exit.z);
    const gz = this.terrain.heightAt(exit.x, exit.z + 3) - this.terrain.heightAt(exit.x, exit.z - 3);
    this.walkers.push({
      mesh,
      t: 0,
      life: 3.4,
      from: mesh.position.clone(),
      to: exit.clone(),
      phase: 'walk',
      heading: Math.atan2(-gx, -gz),
      speed: 7 + Math.random() * 3,
    });
  }

  /* --------------------------------------------------------------- queues */

  _queueSlot(station, index) {
    const slots = station.slots;
    return slots[Math.min(index, slots.length - 1)];
  }

  _playerInQueue(station) {
    const p = this.player;
    return p.state === 'queue' && p.station === station;
  }

  _arrangeQueue(station) {
    const shift = this._playerInQueue(station) ? 1 : 0;
    station.queue.forEach((rider, i) => {
      rider.slot = i + shift;
    });
  }

  _spawnQueueRider(station) {
    if (!station.queue || station.queue.length >= 6) return;
    const mesh = makePerson({ skis: true, palette: randomPalette() });
    const back = station.queue.length + (this._playerInQueue(station) ? 1 : 0);
    const p = this._queueSlot(station, back);
    mesh.position.set(p.x, p.y, p.z);
    this.scene.add(mesh);
    station.queue.push({
      mesh,
      slot: station.queue.length,
      phase: Math.random() * Math.PI * 2,
      waiting: 0,
    });
    this._arrangeQueue(station);
  }

  _updateQueues(dt) {
    for (const station of this.stationList) {
      // The summit station on the chairlift is unload-only: riders step off
      // there and ski away. The valley and mid stations load as well.
      if (!station.unloadOnly) {
        station.spawnTimer -= dt;
        if (station.spawnTimer <= 0) {
          station.spawnTimer = 2.0 + Math.random() * 3.2;
          this._spawnQueueRider(station);
        }
      }
      const dir = station.cableway.dir;
      const dirYaw = station.line.type === 'chair'
        ? Math.atan2(dir.x, dir.z)
        : Math.atan2(-dir.x, -dir.z);
      station.queue.forEach((rider) => {
        const slot = this._queueSlot(station, rider.slot);
        rider.waiting += dt;
        const ground = slot.y;
        rider.mesh.position.lerp(
          tmpV.set(slot.x, ground, slot.z),
          Math.min(1, dt * 2.4)
        );
        rider.mesh.rotation.y = dirYaw + Math.sin(this.time * 0.6 + rider.phase) * 0.12;
        rider.mesh.position.y = ground + Math.sin(this.time * 1.6 + rider.phase) * 0.012;
      });
    }
  }

  _updateWalkers(dt) {
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i];
      w.t += dt;
      w.life -= dt;
      if (w.phase === 'walk') {
        const k = Math.min(1, w.t * 0.62);
        w.mesh.position.lerpVectors(w.from, w.to, k);
        w.mesh.position.y = this.terrain.heightAt(w.mesh.position.x, w.mesh.position.z) + 0.05;
        if (k >= 1) {
          w.phase = 'ski';
          w.t = 0;
          w.life = 5.6;
          w.mesh.rotation.y = w.heading;
        }
      } else {
        w.mesh.position.x += Math.sin(w.heading) * w.speed * dt;
        w.mesh.position.z += Math.cos(w.heading) * w.speed * dt;
        w.mesh.position.y = this.terrain.heightAt(w.mesh.position.x, w.mesh.position.z) + 0.05;
        w.mesh.rotation.y = w.heading;
      }
      if (w.life <= 0) {
        this.scene.remove(w.mesh);
        this.walkers.splice(i, 1);
      }
    }
  }

  _boardFromQueue(cabin, station) {
    const p = this.player;
    // The player is at the head of the line and boards first.
    if (p.state === 'queue' && p.station === station && !p.cabin) {
      const preferred = cabin.spec.playerSeat;
      const seat = cabin.seatOccupied[preferred] ? cabin.freeSeat() : preferred;
      if (seat >= 0 && cabin.seatOccupied[seat] === null) this._boardPlayer(cabin, station, seat);
    }
    const dest = this._destinationId(cabin, station);
    while (cabin.freeSeat() >= 0 && station.queue.length > 0) {
      const queued = station.queue.shift();
      this.scene.remove(queued.mesh);
      this._seatRider(cabin, cabin.freeSeat(), null, dest);
      this.stats.boarded++;
    }
    this._arrangeQueue(station);
  }

  // Where the riders boarding here are going: the next station on a
  // chairlift, or the far terminal of a two-station cableway. On the
  // chairlift most riders from the valley ride to the summit, while a few
  // hop off at the mid station; from the mid everyone continues up.
  _destinationId(cabin, station) {
    const cw = cabin.cableway;
    const line = cw.line;
    if (line.type !== 'chair' || cw.stations.length < 3) {
      return this._otherStationId(station);
    }
    const L = cw.loop.totalLength;
    const ahead = cw.stations
      .filter((st) => st !== station)
      .map((st) => ({ st, d: (st.s - station.s + L) % L }))
      .filter((x) => x.d > 2)
      .sort((a, b) => a.d - b.d);
    if (!ahead.length) return this._otherStationId(station);
    const first = cw.stations[0] === station;
    if (first && ahead.length > 1 && Math.random() < 0.62) {
      return ahead[ahead.length - 1].st.platform.id;
    }
    return ahead[0].st.platform.id;
  }

  _boardPlayer(cabin, station, seat) {
    const p = this.player;
    p.state = 'ride';
    p.cabin = cabin;
    p.line = station.line;
    p.seatIndex = seat;
    p.station = null;
    p.view = 'outside';
    p.lookYaw = 0;
    p.lookPitch = 0;
    p.rideInfo = {
      from: station.platform.name,
      boardedAt: this.time,
    };
    p.boardedPlatform = station.platform.id;
    cabin._playerDock = 0;
    const rider = this._seatRider(cabin, seat, PLAYER_PALETTE, null);
    rider.isPlayer = true;
    p.rider = rider;
    this.skier.root.visible = false;
    this.skier.spray.points.visible = false;
    this.stats.rides++;
    this.cameraSnap = true;
  }

  _exitPlayer(cabin, station) {
    const p = this.player;
    if (!p.rider) return;
    this.speedScale = 1;
    this._showRiders(cabin, true);
    cabin.group.remove(p.rider.mesh);
    const i = cabin.riders.indexOf(p.rider);
    if (i >= 0) cabin.riders.splice(i, 1);
    if (p.rider.seatIndex >= 0) cabin.seatOccupied[p.rider.seatIndex] = null;
    p.rider = null;
    p.cabin = null;
    p.line = null;
    p.seatIndex = -1;
    p.state = 'ski';
    p.rideInfo = null;
    p.boardedPlatform = null;

    const skier = this.skier;
    const dest = station.exitPoint;
    skier.pos.set(dest.x, this.terrain.heightAt(dest.x, dest.z), dest.z);
    skier.vel.set(0, 0, 0);
    skier.lean = 0;
    skier.tuck = 0;
    skier.grounded = true;
    skier.crashed = false;
    skier.crashTime = 0;
    skier.root.visible = true;
    skier.spray.points.visible = true;

    // Face down the fall line so the next turn is natural.
    const gx = this.terrain.heightAt(dest.x + 3, dest.z) - this.terrain.heightAt(dest.x - 3, dest.z);
    const gz = this.terrain.heightAt(dest.x, dest.z + 3) - this.terrain.heightAt(dest.x, dest.z - 3);
    skier.heading = Math.atan2(-gx, -gz);

    // Step off rather than cut: the camera flies from the chair to the
    // skier's shoulder, so the summit or the mid station arrives smoothly.
    skier.camPos.copy(this.camPos);
    skier.camLook.copy(this.camLook);
    skier.cameraSnap = false;
    p.lookYaw = 0;
    p.lookPitch = 0;
    this.look.dragging = false;
    this.look.idle = 0;
    this.cameraSnap = true;
    void cabin;
  }

  /* ----------------------------------------------------------- the request */

  nearestPlatform(pos, radius = 13, boardableOnly = true) {
    let best = null;
    let bestD = radius;
    for (const station of this.stationList) {
      if (boardableOnly && station.unloadOnly) continue;
      const d = Math.hypot(pos.x - station.boarding.x, pos.z - station.boarding.z);
      if (d < bestD) {
        bestD = d;
        best = station;
      }
    }
    return best;
  }

  joinQueue(station) {
    const p = this.player;
    if (p.state !== 'ski') return;
    p.state = 'queue';
    p.station = station;
    p.line = station.line;
    p.cabin = null;
    p.wait = 0;
    this._arrangeQueue(station);
    const slot = this._queueSlot(station, 0);
    this.skier.pos.copy(slot);
    this.skier.vel.set(0, 0, 0);
    this.skier.lean = 0;
    this.skier.tuck = 0;
    this.skier.crashed = false;
    this.skier.root.visible = true;
    this.skier.spray.points.visible = true;
    this.skier.heading = station.line.type === 'chair'
      ? Math.atan2(station.cableway.dir.x, station.cableway.dir.z)
      : Math.atan2(-station.cableway.dir.x, -station.cableway.dir.z);
    this.skier.root.rotation.set(0, this.skier.heading, 0);
    this.cameraSnap = true;

    for (const cabin of station.cableway.cabins) {
      if (cabin.freeSeat() < 0) continue;
      if (cabin._stationWindow === station) {
        this._boardFromQueue(cabin, station);
        break;
      }
    }
  }

  leaveQueue() {
    const p = this.player;
    if (p.state !== 'queue') return;
    const station = p.station;
    p.state = 'ski';
    p.station = null;
    p.line = null;
    this._arrangeQueue(station);
    const dir = station.cableway.dir;
    this.skier.pos.addScaledVector(tmpV.set(-dir.x, 0, -dir.z), 4);
    this.skier.pos.y = this.terrain.heightAt(this.skier.pos.x, this.skier.pos.z);
    this.skier.vel.set(0, 0, 0);
    this.skier.grounded = true;
    this.skier.heading = Math.atan2(dir.x, dir.z);
    this.skier.cameraSnap = true;
    this.cameraSnap = true;
  }

  abandon() {
    const p = this.player;
    if (p.state === 'ride' && p.rider && p.cabin) {
      p.cabin.group.remove(p.rider.mesh);
      const i = p.cabin.riders.indexOf(p.rider);
      if (i >= 0) p.cabin.riders.splice(i, 1);
      if (p.rider.seatIndex >= 0) p.cabin.seatOccupied[p.rider.seatIndex] = null;
    }
    if (p.state === 'queue' && p.station) {
      this._arrangeQueue(p.station);
    }
    p.state = 'ski';
    p.station = null;
    p.line = null;
    p.cabin = null;
    p.rider = null;
    p.seatIndex = -1;
    p.rideInfo = null;
    p.boardedPlatform = null;
    p.prompt = null;
    this.speedScale = 1;
    p.action = null;
    this.skier.root.visible = true;
    this.skier.spray.points.visible = true;
    this.cameraSnap = true;
  }

  toggleSpeed() {
    this.speedScale = this.speedScale === 1 ? 2 : 1;
    return this.speedScale;
  }

  toggleView() {
    if (this.player.state !== 'ride') return;
    // A chair has no inside: the open seat is the whole point of the ride.
    if (this.player.line && this.player.line.type === 'chair') {
      this.player.view = 'outside';
      return;
    }
    this.player.view = this.player.view === 'outside' ? 'inside' : 'outside';
    this.cameraSnap = true;
  }

  interact() {
    const p = this.player;
    if (p.state === 'ski') {
      const near = this.nearestPlatform(this.skier.pos, 14);
      if (near) {
        this.joinQueue(near);
        return true;
      }
      return false;
    }
    if (p.state === 'queue') {
      this.leaveQueue();
      return true;
    }
    if (p.state === 'ride' && p.cabin && p.cabin._stationWindow) {
      const st = p.cabin._stationWindow;
      if (st.platform.id === p.boardedPlatform) return false;
      this._exitPlayer(p.cabin, st);
      return true;
    }
    return false;
  }

  get focus() {
    const p = this.player;
    if (p.state === 'ride' && p.cabin) {
      tmpV.copy(p.cabin.group.position);
      tmpV.y += p.cabin.spec.height * 0.5;
      return tmpV;
    }
    return this.skier.pos;
  }

  /* -------------------------------------------------------------- simulate */

  update(dt, input, camera) {
    const liftDt = dt * this.speedScale;
    this.time += liftDt;
    this._updateQueues(liftDt);
    this._updateCabins(liftDt);
    this._updateWalkers(liftDt);

    const p = this.player;
    if (p.state === 'queue') {
      this._placePlayerInQueue();
      this._queueCamera(dt, camera);
    } else if (p.state === 'ride') {
      this._rideCamera(dt, input, camera);
    }
    if (this.ui) this.ui(this._snapshot());
  }

  _placePlayerInQueue() {
    const p = this.player;
    const station = p.station;
    if (!station) return;
    const slot = this._queueSlot(station, 0);
    this.skier.pos.copy(slot);
    this.skier.vel.set(0, 0, 0);
    this.skier.root.visible = true;
    this.skier.heading = station.line.type === 'chair'
      ? Math.atan2(station.cableway.dir.x, station.cableway.dir.z)
      : Math.atan2(-station.cableway.dir.x, -station.cableway.dir.z);
    this.skier.root.rotation.set(0, this.skier.heading, 0);
    this.skier.root.position.copy(this.skier.pos);
  }

  _stationFactor(cableway, s) {
    let f = 1;
    for (const st of cableway.stations) {
      const d = loopDist(s, st.s, cableway.loop.totalLength);
      if (d < 7) f = Math.min(f, 0.16);
      else if (d < 36) f = Math.min(f, 0.16 + 0.84 * ((d - 7) / 29));
    }
    return f;
  }

  _stationAt(cableway, s, window = 12) {
    for (const st of cableway.stations) {
      if (loopDist(s, st.s, cableway.loop.totalLength) < window) return st;
    }
    return null;
  }

  _updateCabins(dt) {
    for (const cableway of this.cableways) {
      const line = cableway.line;
      const L = cableway.loop.totalLength;

      for (const cabin of cableway.cabins) {
        const ordered = cableway.cabins;
        let ahead = cabin;
        let aheadGap = Infinity;
        for (const other of ordered) {
          if (other === cabin) continue;
          const g = (other.s - cabin.s + L) % L;
          if (g < aheadGap) {
            aheadGap = g;
            ahead = other;
          }
        }

        if (cabin.dwell > 0) {
          cabin.speed = 0;
          cabin.dwell = Math.max(0, cabin.dwell - dt);
        } else if (line.type === 'tram') {
          const st = this._stationAt(cableway, cabin.s, 2.2);
          if (st && cabin._tramDwellStation !== st) {
            cabin._tramDwellStation = st;
            cabin.dwell = line.dwell || 12;
            cabin.speed = 0;
          } else {
            const target = line.speed * (aheadGap < 30 ? 0.4 : 1);
            cabin.speed += (target - cabin.speed) * Math.min(1, dt * 0.9);
          }
        } else {
          let target = line.speed * this._stationFactor(cableway, cabin.s);
          if (aheadGap < 16) target = Math.min(target, ahead.speed * 0.92);
          cabin.speed += (target - cabin.speed) * Math.min(1, dt * 1.8);
          if (cabin.speed < 0.02) cabin.speed = 0.02;
        }

        cabin.s = (cabin.s + cabin.speed * dt) % L;

        if (line.type === 'tram' && !this._stationAt(cableway, cabin.s, 3.0)) {
          cabin._tramDwellStation = null;
        }

        const st = this._stationAt(cableway, cabin.s, 12);
        const docked = st && (cabin.speed < 2.9 || (line.type === 'tram' && cabin.dwell > 0));
        cabin._stationWindow = docked ? st : null;

        if (docked) {
          if (cabin.previousStation !== st) {
            cabin.previousStation = st;
            for (let k = cabin.riders.length - 1; k >= 0; k--) {
              const rider = cabin.riders[k];
              if (rider.isPlayer) continue;
              if (rider.destination === st.platform.id) {
                this._removeRider(cabin, rider, st);
              }
            }
          }
          cabin.boardTimer -= dt;
          const canBoard = line.type === 'tram' ? cabin.dwell > 0 : cabin.speed < 2.7;
          if (canBoard && cabin.boardTimer <= 0) {
            cabin.boardTimer = 0.32;
            this._boardFromQueue(cabin, st);
          }

          // A chairlift has to empty at the summit: the rope turns the corner
          // and heads down the mountain from there. Give the rider a moment to
          // read the view, then set them down on the summit snow.
          if (line.type === 'chair' && st && st.unloadOnly) {
            const rider = cabin.riders.find((r) => r.isPlayer);
            const last = cableway.stations[cableway.stations.length - 1];
            if (rider && st === last) {
              cabin._playerDock += dt;
              if (cabin._playerDock > 1.1) this._exitPlayer(cabin, st);
            } else {
              cabin._playerDock = 0;
            }
          } else {
            cabin._playerDock = 0;
          }
        } else if (cabin.previousStation) {
          cabin.previousStation = null;
          cabin._playerDock = 0;
        }

        cabin.setDoors(docked ? 1 : 0);
        cabin.updateDoors(dt);
        this._placeCabin(cabin);
      }

      // The bullwheels turn with the rope, slow and steady.
      for (const st of cableway.stations) {
        if (st.wheel) st.wheel.rotation.y += (line.speed * 0.7 * dt) / 2.25;
      }
    }
  }

  /* ---------------------------------------------------------------- camera */

  _queueCamera(dt, camera) {
    const p = this.player;
    const st = p.station;
    if (!st) return;
    const cw = st.cableway;
    const top = cw.stations[1] === st;
    const facing = top ? -1 : 1;
    const target = tmpV
      .copy(st.boarding)
      .addScaledVector(cw.dir, -1.2 * facing)
      .addScaledVector(cw.perp, 2.8);
    target.y = st.boarding.y + 1.95;
    const look = tmpV2
      .copy(st.boarding)
      .addScaledVector(cw.dir, 14.0 * facing)
      .addScaledVector(cw.perp, 0.8);
    look.y = st.boarding.y + 1.25;
    this._smoothCamera(camera, target, look, dt, 3.0);
    const next = this._nextCabin(st);
    p.wait = next ? next.time : 0;
  }

  _nextCabin(station) {
    const cw = station.cableway;
    let best = null;
    let bestD = Infinity;
    for (const cabin of cw.cabins) {
      if (cabin.freeSeat() < 0) continue;
      const d = (station.s - cabin.s + cw.loop.totalLength) % cw.loop.totalLength;
      if (d < bestD) {
        bestD = d;
        best = cabin;
      }
    }
    if (!best) return null;
    return { cabin: best, time: bestD / Math.max(2.4, best.speed), distance: bestD };
  }

  _rideCamera(dt, input, camera) {
    const p = this.player;
    const cabin = p.cabin;
    if (!cabin) return;
    const pos = cabin.group.position;
    const tan = cabin.tangent || tmpV.set(0, 0, 1);
    const perp = tmpV2.set(-tan.z, 0, tan.x);

    // Ease the look back to the line of travel after the rider lets go.
    if (this.look.dragging) this.look.idle = 0;
    else {
      this.look.idle += dt;
      if (this.look.idle > 1.5) {
        const k = 1 - Math.exp(-1.3 * dt);
        p.lookYaw += (0 - p.lookYaw) * k;
        p.lookPitch += (0 - p.lookPitch) * k;
      }
    }

    if (p.view === 'inside' && cabin.spec.type === 'gondola') {
      // Sit on the window bench and turn out through the near glass, so the
      // ride is a panorama and the other riders sit beside and behind.
      this._showRiders(cabin, false);
      if (input && input.look) {
        p.lookYaw += input.look.x * dt * 1.7;
        p.lookPitch = Math.max(-0.55, Math.min(0.55, p.lookPitch + input.look.y * dt * 1.3));
      }
      p.lookYaw *= 1 - Math.min(1, dt * 0.35);
      const seat = cabin.spec.seats[p.seatIndex] || cabin.spec.seats[0] || { x: -0.7, z: 0 };
      const yaw = cabin.group.rotation.y;
      const side = seat.x <= 0 ? -1 : 1;
      const outX = side * Math.cos(yaw);
      const outZ = -side * Math.sin(yaw);
      const lx = seat.x + side * 0.16;
      const eye = new THREE.Vector3(
        pos.x + lx * Math.cos(yaw) + seat.z * Math.sin(yaw),
        pos.y + cabin.spec.height * 0.62,
        pos.z - lx * Math.sin(yaw) + seat.z * Math.cos(yaw)
      );
      const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const outward = new THREE.Vector3(outX, 0, outZ).addScaledVector(forward, 0.2);
      const baseYaw = Math.atan2(outward.x, outward.z) + p.lookYaw;
      const lookDir = new THREE.Vector3(Math.sin(baseYaw), -0.06 + p.lookPitch, Math.cos(baseYaw));
      const target = new THREE.Vector3().copy(eye).addScaledVector(lookDir, 26);
      this._smoothCamera(camera, eye, target, dt, 12, true);
    } else {
      // A chair is open to the mountain; the gondola is chased from outside
      // the station roof so the whole ride reads. The camera starts beside
      // the rider looking across the valley and orbits the chair as the
      // rider drags, then eases back to that side.
      this._showRiders(cabin, true);
      const orbit = 2.034 + p.lookYaw;
      const dist = 17.9;
      const target = new THREE.Vector3()
        .copy(pos)
        .addScaledVector(tan, Math.cos(orbit) * dist)
        .addScaledVector(perp, Math.sin(orbit) * dist);
      target.y = Math.max(
        pos.y + 4.4 + p.lookPitch * 15,
        this.terrain.heightAt(target.x, target.z) + 2.4
      );
      const look = new THREE.Vector3().copy(pos).addScaledVector(tan, 2.4);
      look.y += 1.3;
      this._smoothCamera(camera, target, look, dt, 3.4);
    }
  }

  _showRiders(cabin, visible) {
    for (const rider of cabin.riders) rider.mesh.visible = visible;
  }

  _smoothCamera(camera, target, look, dt, speed, exact = false) {
    const k = exact ? 1 : 1 - Math.exp(-speed * dt);
    if (this.cameraSnap) {
      this.camPos.copy(target);
      this.camLook.copy(look);
      this.cameraSnap = false;
    } else {
      this.camPos.lerp(target, k);
      this.camLook.lerp(look, Math.min(1, k * 1.4));
    }
    camera.position.copy(this.camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.camLook);
    camera.fov += (64 - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
  }

  /* ---------------------------------------------------------------- state */

  _stationInWindow(cabin) {
    return cabin._stationWindow || null;
  }

  _stationName(station) {
    return station ? station.platform.name : '—';
  }

  _snapshot() {
    const p = this.player;
    let prompt = null;
    let action = null;
    const near = this.nearestPlatform(this.skier.pos, 120, false);
    let nearest = null;
    let nearestD = Infinity;
    for (const st of this.stationList) {
      const d = Math.hypot(this.skier.pos.x - st.boarding.x, this.skier.pos.z - st.boarding.z);
      if (d < nearestD) {
        nearestD = d;
        nearest = st;
      }
    }
    let location = near
      ? near.platform.name
      : nearest
        ? `${nearest.platform.name} · ${Math.round(nearestD)} m`
        : 'The mountain';

    if (p.state === 'ski') {
      const board = this.nearestPlatform(this.skier.pos, 14);
      if (board && this.skier.speedKmh < 26) {
        prompt = board.line.type === 'chair'
          ? `Queue for the ${board.line.name} chair`
          : `Queue for ${board.line.name}`;
        action = 'E';
      }
    } else if (p.state === 'queue' && p.station) {
      const secs = Math.max(1, Math.round(p.wait || 0));
      prompt = p.station.line.type === 'chair'
        ? `Next chair in ${secs}s`
        : `Next cabin in ${secs}s`;
      action = 'E · leave queue';
      location = p.station.platform.name;
    } else if (p.state === 'ride' && p.cabin) {
      const st = p.cabin._stationWindow;
      if (st && st.platform.id !== p.boardedPlatform) {
        prompt = `Get off at ${st.platform.name}`;
        action = 'E';
      }
      location = st ? st.platform.name : 'On the chair';
    }

    let rideInfo = null;
    if (p.state === 'ride' && p.cabin) {
      const cabin = p.cabin;
      const cw = cabin.cableway;
      const next = this._nextStation(cw, cabin);
      const last = cw.stations[cw.stations.length - 1];
      const climb = last ? cabin.s / Math.max(1, last.s) : 0;
      rideInfo = {
        line: cw.line,
        nextStation: next ? next.platform.name : '—',
        progress: Math.max(0, Math.min(1, climb)),
        docked: !!cabin._stationWindow && cabin._stationWindow.platform.id !== p.boardedPlatform,
        view: p.view,
        speed: cabin.speed,
        from: p.rideInfo ? p.rideInfo.from : '—',
      };
    }

    p.prompt = prompt;
    p.action = action;

    return {
      playerState: p.state,
      prompt,
      action,
      ride: rideInfo,
      location,
      nearest: nearest
        ? { name: nearest.platform.name, distance: Math.round(nearestD) }
        : null,
      lines: this.cableways.map((cw) => ({
        line: cw.line,
        cabins: cw.cabins.length,
        active: p.state !== 'ski' && p.line === cw.line,
        queue: this.stationList
          .filter((st) => st.cableway === cw)
          .reduce((n, st) => n + st.queue.length, 0),
      })),
      stats: this.stats,
      speedScale: this.speedScale,
      time: this.time,
    };
  }

  _nextStation(cableway, cabin) {
    const L = cableway.loop.totalLength;
    const ahead = cableway.stations
      .map((st) => ({ st, d: (st.s - cabin.s + L) % L }))
      .filter((x) => x.d > 3)
      .sort((a, b) => a.d - b.d);
    if (ahead.length) return ahead[0].st;
    // Sitting exactly on the last stop: the next one is the first after the
    // turnaround.
    return cableway.stations[0];
  }

  _otherStationId(station) {
    const line = station.line;
    return line.stations.find((id) => id !== station.platform.id) || line.stations[0];
  }
}
