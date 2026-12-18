// Lift operations: the weather's hand on the resort's machinery.
//
// Every lift has the wind and visibility it can safely run in. Above those
// limits it first goes on hold — slowed, still turning — and in a real storm it
// closes outright. Reopening is deliberately slow: a lift does not restart the
// instant a gust drops, it waits for conditions to hold, because a chair
// stopped in a gust line is worse than a chair that never left the station.
//
// The geometry of the lifts lives with the lift milestone; this module owns
// their operating state, which any lift rendering and the HUD both read.

/// The resort's four cableways, base to summit. The ids match the lift
/// network's own lines, so the operating state here can be looked up by a lift
/// that knows only its id.
///
/// `level` is height up the mountain (0 valley .. 3 high alpine), `exposure`
/// scales the wind the lift feels, and the limits are its own: a gondola holds
/// less wind than a heavy tram, and a lower line loses visibility first.
export const LIFTS = [
  {
    id: 'dorf',
    name: 'Dorfbahn',
    type: 'Village gondola',
    level: 0,
    exposure: 0.85,
    maxWind: 13,
    maxGust: 20,
    minVis: 900,
  },
  {
    id: 'panorama',
    name: 'Panoramabahn',
    type: 'Panorama gondola',
    level: 1,
    exposure: 1.0,
    maxWind: 14,
    maxGust: 21,
    minVis: 800,
  },
  {
    id: 'gipfel',
    name: 'Gipfelbahn',
    type: 'Summit gondola',
    level: 2,
    exposure: 1.12,
    maxWind: 16,
    maxGust: 24,
    minVis: 700,
  },
  {
    id: 'gletscher',
    name: 'Gletscherbahn',
    type: 'Aerial tram',
    level: 3,
    exposure: 1.25,
    maxWind: 18,
    maxGust: 27,
    minVis: 600,
  },
];

/// Higher lifts stand in the wind; this maps exposure onto the wind they feel.
const windFactor = (exposure) => 0.55 + exposure * 0.55;

/// A lift clears the valley fog as it climbs: the upper stations are often in
/// sunshine while the village is under a cloud sea.
const fogRelief = (lift, w) =>
  w.fogBank > 0.25 && w.precip < 0.22 ? 1 + lift.level * 0.7 : 1;

const formatVisibility = (metres) =>
  metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`;

export class LiftOperations {
  constructor() {
    this.lifts = LIFTS.map((lift) => ({
      ...lift,
      state: 'open', // open | hold | closed
      speed: 1, // fraction of line speed the lift is turning at
      reason: '',
      goodFor: 60, // seconds of acceptable conditions
      stateSince: -30,
    }));
    this.time = 0;
    this.onChange = null;
    this.lastChange = null;
  }

  update(dt, w) {
    this.time += dt;
    let changed = false;

    for (const lift of this.lifts) {
      const factor = windFactor(lift.exposure);
      const wind = w.windSpeed * factor;
      const gust = w.windGust * factor;
      const vis = w.visibilityNow * fogRelief(lift, w);

      // Hard limits: the lift cannot run at all.
      let fail = '';
      if (gust >= lift.maxGust) {
        fail = `Gusts ${Math.round(gust)} m/s at the line, against a ${lift.maxGust} m/s limit`;
      } else if (vis < lift.minVis) {
        fail = `Visibility ${formatVisibility(vis)} below the ${formatVisibility(lift.minVis)} minimum`;
      } else if (wind >= lift.maxWind * 1.25) {
        fail = `Sustained wind ${Math.round(wind)} m/s at the line, against a ${lift.maxWind} m/s limit`;
      }

      // Soft limits: still legal, but not something to run at full speed.
      let soft = '';
      if (!fail) {
        if (gust >= lift.maxGust * 0.82) {
          soft = `Gusts ${Math.round(gust)} m/s at the line — running slow`;
        } else if (vis < lift.minVis * 1.4) {
          soft = `Visibility ${formatVisibility(vis)} — running slow`;
        }
      }

      lift.goodFor = fail ? 0 : lift.goodFor + dt;

      // Hysteresis. A closed lift needs 22 s of clean weather to reopen, a held
      // one 12 s. Until then it keeps its state, so conditions have to settle
      // rather than merely touch the limit.
      const reopenDelay = lift.state === 'closed' ? 22 : 12;
      let next = lift.state;
      if (fail) {
        next = 'closed';
      } else if (soft) {
        next = lift.goodFor > 12 ? 'open' : 'hold';
      } else if (lift.goodFor > reopenDelay) {
        next = 'open';
      }

      // A stopped lift is never restarted within its minimum stop time, and a
      // running one is not stopped again the moment it starts: gusts cross the
      // limit every few seconds in a storm, and a lift that obeyed each
      // crossing would never turn at all. A hard failure always stops it at
      // once — this is only about the restart side of the cycle.
      const dwell = this.time - lift.stateSince;
      if (lift.state === 'closed' && next !== 'closed' && dwell < 25) next = 'closed';
      if (lift.state === 'hold' && next === 'open' && dwell < 10) next = 'hold';

      // A lift that is already stopped keeps a reason while it waits out its
      // restart delay, so the HUD never shows a stopped lift with no reason.
      lift.reason =
        fail ||
        soft ||
        (next !== 'open' && lift.state !== 'open'
          ? 'Conditions improving — waiting to restart'
          : '');
      if (next !== lift.state) {
        this.lastChange = {
          id: lift.id,
          name: lift.name,
          from: lift.state,
          to: next,
          reason: lift.reason,
        };
        lift.state = next;
        lift.stateSince = this.time;
        changed = true;
      }
      lift.speed = lift.state === 'open' ? 1 : lift.state === 'hold' ? 0.45 : 0;
    }

    if (changed) this.onChange?.(this.summary());
  }

  /// What the HUD banner needs, and what the lift rendering needs to know
  /// whether to turn a line at all.
  summary() {
    const open = this.lifts.filter((l) => l.state === 'open').length;
    const held = this.lifts.filter((l) => l.state === 'hold').length;
    const closed = this.lifts.filter((l) => l.state === 'closed').length;
    const worst = this.lifts.find((l) => l.state === 'closed') ?? this.lifts.find((l) => l.state === 'hold');
    return {
      total: this.lifts.length,
      open,
      held,
      closed,
      lifts: this.lifts,
      lastChange: this.lastChange,
      worst: worst
        ? { name: worst.name, state: worst.state, reason: worst.reason }
        : null,
    };
  }
}
