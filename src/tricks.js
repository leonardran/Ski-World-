// Ski World — the trick book and the trick run
//
// A trick pops you off the snow, turns you through the air, and pays out XP
// when you land it. Anything still turning when you touch down is half value;
// a fall is worth nothing.

const SPIN_RATE = 16;      // rad/s the skis come round in the air
const FLIP_RATE = 13;      // rad/s through a flip

export const TRICKS = [
  { id: 'spin-left', name: '360L', label: '360 left', key: '1', spin: -Math.PI * 2, xp: 80 },
  { id: 'spin-right', name: '360R', label: '360 right', key: '2', spin: Math.PI * 2, xp: 80 },
  { id: 'spin-540', name: '540', label: '540', key: '3', spin: Math.PI * 3, xp: 140 },
  { id: 'spin-720', name: '720', label: '720', key: '4', spin: Math.PI * 4, xp: 300 },
  { id: 'indy', name: 'Indy', label: 'Indy grab', key: '5', grab: 'indy', xp: 60 },
  { id: 'mute', name: 'Mute', label: 'Mute grab', key: '6', grab: 'mute', xp: 75 },
  { id: 'tail', name: 'Tail', label: 'Tail grab', key: '7', grab: 'tail', xp: 90 },
  { id: 'backflip', name: 'Flip', label: 'Backflip', key: '8', flip: -Math.PI * 2, xp: 220 },
  { id: 'doubleflip', name: 'Double', label: 'Double backflip', key: '9', flip: -Math.PI * 4, xp: 420 },
  { id: 'spin-180', name: '180', label: '180', key: '0', spin: Math.PI, xp: 40 },
];

// move `value` toward `target` by at most `step`
function stepToward(value, target, step) {
  const d = target - value;
  if (d > step) return value + step;
  if (d < -step) return value - step;
  return target;
}

export class TrickRun {
  constructor() {
    this.active = false;
    this.queued = [];
    this.tricks = [];
    this.spinTarget = 0;
    this.flipTarget = 0;
    this.spin = 0;          // what the skier has actually turned
    this.flip = 0;
    this.grab = null;
    this.grabTime = 0;
    this.time = 0;
    this.label = '';
  }

  start(trick) {
    if (!trick) return;
    if (this.active) {
      this._add(trick);
      return;
    }
    this.queued.push(trick);
    this.label = this._label(this.queued);
  }

  _label(list) {
    return list.map((t) => t.name).join(' · ');
  }

  _add(trick) {
    const t = {
      ...trick,
      doneSpin: this.spinTarget + (trick.spin || 0),
      doneFlip: this.flipTarget + (trick.flip || 0),
    };
    this.tricks.push(t);
    this.spinTarget += trick.spin || 0;
    this.flipTarget += trick.flip || 0;
    if (trick.grab) {
      this.grab = trick.grab;
      this.grabTime = 0.55;
    }
    this.label = this._label(this.tricks);
  }

  // called every frame while riding; returns a landing result on touchdown
  update(dt, skier) {
    if (skier.crashed) {
      if (!this.active && this.queued.length === 0) return null;
      return this._finish(true, skier);
    }
    if (!this.active) {
      // a leftover turn from the last landing settles on the snow
      this._settle(dt, skier);
      if (this.queued.length === 0 || skier.grounded) return null;
      this.active = true;
      this.time = 0;
      const queued = this.queued;
      this.queued = [];
      for (const trick of queued) this._add(trick);
    }
    if (skier.grounded) return this._finish(false, skier);

    this.time += dt;
    this.spin = stepToward(this.spin, this.spinTarget, SPIN_RATE * dt);
    this.flip = stepToward(this.flip, this.flipTarget, FLIP_RATE * dt);
    if (this.grabTime > 0) this.grabTime -= dt;
    skier.trickSpin = this.spin;
    skier.trickFlip = this.flip;
    skier.grabKind = this.grab;
    skier.grab = this.grab && this.grabTime > 0 ? 1 : 0;
    return null;
  }

  _finish(crashed, skier) {
    let xp = 0;
    let rough = false;
    const names = [];
    for (const trick of this.tricks) {
      const spun = Math.abs(trick.doneSpin - this.spin) < 0.45;
      const flipped = Math.abs(trick.doneFlip - this.flip) < 0.45;
      if (spun && flipped) {
        xp += trick.xp;
        names.push(trick.name);
      } else {
        rough = true;
      }
    }
    if (rough) xp = Math.round(xp * 0.5);
    if (crashed) xp = 0;
    const result = { xp, names, crashed, rough, count: this.tricks.length };
    this.resetRun(skier);
    return result;
  }

  _settle(dt, skier) {
    if (skier.trickSpin) skier.trickSpin = stepToward(skier.trickSpin, 0, 12 * dt);
    if (skier.trickFlip) skier.trickFlip = stepToward(skier.trickFlip, 0, 12 * dt);
  }

  resetRun(skier) {
    const spin = this.spin;
    const flip = this.flip;
    this.active = false;
    this.queued = [];
    this.tricks = [];
    this.spinTarget = 0;
    this.flipTarget = 0;
    this.spin = 0;
    this.flip = 0;
    this.grab = null;
    this.grabTime = 0;
    this.time = 0;
    this.label = '';
    if (skier) {
      // whole turns are invisible; only a leftover half-turn has to settle
      const turn = Math.PI * 2;
      skier.trickSpin = spin % turn;
      skier.trickFlip = flip % turn;
      skier.grab = 0;
      skier.grabKind = null;
    }
  }
}
