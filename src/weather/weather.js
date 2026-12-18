// The weather system: the one place on the mountain that decides what the sky
// is doing, and the source every other system reads from.
//
// What it publishes, and who listens:
//   cloudCover, precipitation, fogBank   the sky, the clouds and the fog banks
//   visibility, extinction               the terrain haze and the HUD
//   windSpeed, windGust, windDir         snowfall drift, spindrift, lift limits
//   temperature                          the snow surface model
//   snowRate                             how fast the snowpack changes
//
// Weather is continuous, never discrete: a regime sets target values and the
// system eases toward them, so a snowstorm arrives as thickening cloud, then a
// rising wind, then flakes, rather than as a switch. Each regime holds for a
// while and then hands over to a neighbouring one by weight, which keeps the
// mountain cycling through sunshine, cloud, storms and valley fog on its own.
//
// Everything in this file is plain JavaScript: no Three.js, so the state can be
// stepped and inspected outside the renderer (and in a console) with no setup.

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const between = (range) => range[0] + Math.random() * (range[1] - range[0]);

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/// Every regime: what it feels like, the values it pulls the weather toward,
/// how long it lasts, and where it tends to go next.
export const REGIMES = {
  bluebird: {
    name: 'Clear & sunny',
    short: 'Bluebird',
    icon: 'sun',
    cloud: [0.02, 0.1],
    precip: [0, 0],
    fogBank: [0, 0.02],
    wind: [1, 4],
    temp: [-10, -3],
    visibility: [35000, 60000],
    duration: [110, 190],
    announce: 'Skies clearing — bluebird conditions',
    next: { sunny: 0.45, partly: 0.35, overcast: 0.2 },
  },
  sunny: {
    name: 'Bright sunshine',
    short: 'Sunny',
    icon: 'sun',
    cloud: [0.12, 0.34],
    precip: [0, 0.03],
    fogBank: [0, 0.04],
    wind: [2, 6],
    temp: [-8, -1],
    visibility: [28000, 45000],
    duration: [90, 170],
    announce: 'Bright sunshine across the mountain',
    next: { partly: 0.4, bluebird: 0.2, overcast: 0.3, flurries: 0.1 },
  },
  partly: {
    name: 'Partly cloudy',
    short: 'Cloudy',
    icon: 'sunCloud',
    cloud: [0.35, 0.65],
    precip: [0, 0.08],
    fogBank: [0.01, 0.06],
    wind: [3, 8],
    temp: [-7, 0],
    visibility: [24000, 40000],
    duration: [80, 150],
    announce: 'Clouds building over the ridge',
    next: { sunny: 0.25, overcast: 0.35, flurries: 0.25, shower: 0.15 },
  },
  overcast: {
    name: 'Overcast',
    short: 'Overcast',
    icon: 'cloud',
    cloud: [0.8, 0.98],
    precip: [0, 0.08],
    fogBank: [0, 0.06],
    wind: [4, 9],
    temp: [-8, 0],
    visibility: [18000, 30000],
    duration: [80, 150],
    announce: 'A grey lid settles over the mountain',
    next: { flurries: 0.4, shower: 0.25, partly: 0.2, valleyFog: 0.15 },
  },
  flurries: {
    name: 'Snow flurries',
    short: 'Flurries',
    icon: 'snow',
    cloud: [0.9, 1],
    precip: [0.12, 0.28],
    fogBank: [0.05, 0.14],
    wind: [3, 8],
    temp: [-12, -4],
    visibility: [12000, 20000],
    duration: [70, 140],
    announce: 'Light flurries drifting through the valley',
    next: { shower: 0.4, overcast: 0.3, partly: 0.1, storm: 0.2 },
  },
  shower: {
    name: 'Snow shower',
    short: 'Snow shower',
    icon: 'snow',
    cloud: [0.96, 1],
    precip: [0.35, 0.55],
    fogBank: [0.04, 0.12],
    wind: [7, 12],
    temp: [-13, -5],
    visibility: [7000, 12000],
    duration: [70, 130],
    announce: 'A snow shower moves in off the ridge',
    next: { storm: 0.45, flurries: 0.25, overcast: 0.2, blizzard: 0.1 },
  },
  storm: {
    name: 'Snowstorm',
    short: 'Snowstorm',
    icon: 'storm',
    cloud: [1, 1],
    precip: [0.72, 0.88],
    fogBank: [0.2, 0.36],
    wind: [13, 19],
    temp: [-16, -7],
    visibility: [2200, 4000],
    duration: [75, 140],
    announce: 'Snowstorm — wind rising, visibility falling',
    next: { shower: 0.35, blizzard: 0.3, overcast: 0.2, flurries: 0.15 },
  },
  blizzard: {
    name: 'Blizzard',
    short: 'Blizzard',
    icon: 'storm',
    cloud: [1, 1],
    precip: [0.92, 1],
    fogBank: [0.35, 0.55],
    wind: [22, 32],
    temp: [-20, -10],
    visibility: [260, 600],
    duration: [60, 110],
    announce: 'Blizzard — whiteout, lifts closing',
    next: { storm: 0.65, shower: 0.35 },
  },
  valleyFog: {
    name: 'Valley fog',
    short: 'Fog',
    icon: 'fog',
    cloud: [0.2, 0.6],
    precip: [0, 0],
    fogBank: [0.82, 1],
    wind: [0.3, 2],
    temp: [-12, -4],
    visibility: [16000, 26000],
    duration: [90, 170],
    announce: 'A fog bank is rolling up the valley',
    next: { partly: 0.3, overcast: 0.25, bluebird: 0.2, sunny: 0.25 },
  },
};

export const REGIME_IDS = Object.keys(REGIMES);

/// The extinction coefficient of the valley fog layer at its densest, in 1/m.
/// A value of 0.0065 puts the far end of a thick fog bank about 600 m away,
/// which is what the terrain shader integrates through for its height fog.
export const FOG_BANK_EXTINCTION = 0.0065;

/// Snowfall in cm/h at full precipitation. A full blizzard lands near 2.6 cm/h,
/// a snowstorm about 2 cm/h — heavy snow, not a drizzle.
const SNOW_RATE_AT_FULL = 2.7;

export class WeatherSystem {
  constructor({ start = 'sunny' } = {}) {
    this.time = 0;
    this.regimeTime = 0;
    this.regimeDuration = 120;
    this.current = null;
    this.previous = null;
    this.hold = 0; // seconds before the automatic cycle resumes
    this.ease = 1; // manual changes speed up the easing for a while

    // Continuous state. These start at the regime's values rather than at zero
    // so the first frame is already a settled sky.
    this.cloud = 0;
    this.precip = 0;
    this.fogBank = 0;
    this.visibility = 30000;
    this.windBase = 3;
    this.windSpeed = 3;
    this.windGust = 4;
    this.windAngle = -2.1;
    this.windAngleTarget = -2.1;
    this.temperature = -6;

    this.snowRate = 0;
    this.visibilityNow = 30000;
    this.heightVisibility = Infinity;
    this.severity = 0;

    this.onChange = null;
    this.setRegime(start, { instant: true });
    this._derive();
  }

  /// Switch to a named regime now. The sky still eases into it, but faster than
  /// the automatic cycle would, and the automatic cycle pauses for `hold`
  /// seconds so the new conditions get a chance to breathe.
  setRegime(id, { instant = false, hold = 150 } = {}) {
    const regime = REGIMES[id];
    if (!regime) throw new Error(`Unknown weather regime: ${id}`);

    this.previous = this.current;
    this.current = id;
    this.regimeTime = 0;
    this.regimeDuration = between(regime.duration);
    this.hold = instant ? 0 : hold;
    this.ease = instant ? 1 : 3.2;

    this.target = {
      cloud: between(regime.cloud),
      precip: between(regime.precip),
      fogBank: between(regime.fogBank),
      wind: between(regime.wind),
      temp: between(regime.temp),
      visibility: between(regime.visibility),
      angle: this.windAngleTarget + (Math.random() - 0.5) * 1.4,
    };

    if (instant) {
      this.cloud = this.target.cloud;
      this.precip = this.target.precip;
      this.fogBank = this.target.fogBank;
      this.windBase = this.target.wind;
      this.windSpeed = this.target.wind;
      this.windGust = this.target.wind * 1.4;
      this.windAngle = this.target.angle;
      this.windAngleTarget = this.target.angle;
      this.visibility = this.target.visibility;
      this.temperature = this.target.temp;
      this.time = Math.random() * 40;
    }

    const snapshot = this.snapshot();
    // Re-selecting the regime that is already running is not news.
    if (!instant && this.previous !== id) this.onChange?.(snapshot, this.previous);
    return snapshot;
  }

  /// Hands over to a neighbouring regime, weighted by what tends to follow it.
  _advance() {
    const regime = REGIMES[this.current];
    const options = Object.entries(regime.next);
    const total = options.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = Math.random() * total;
    let choice = options[0][0];
    for (const [id, weight] of options) {
      roll -= weight;
      if (roll <= 0) {
        choice = id;
        break;
      }
    }
    this.setRegime(choice, { hold: 0 });
  }

  /// Runs every frame, and must always leave the derived values usable: the
  /// first frame of a page can arrive with dt = 0, and a wind vector left
  /// undefined here used to poison every drift derived from it.
  update(dt) {
    if (!(dt > 0)) dt = 0;
    this.time += dt;
    this.regimeTime += dt;
    if (this.hold > 0) this.hold -= dt;
    if (this.regimeTime >= this.regimeDuration && this.hold <= 0) this._advance();

    // Easing. Each parameter has its own time constant: temperature drifts
    // over minutes, cloud cover moves in half a minute, and a manual change
    // runs three times faster so the controls feel responsive.
    this.ease += (1 - this.ease) * Math.min(1, dt / 25);
    const k = (tau) => 1 - Math.exp((-dt * this.ease) / tau);

    this.cloud += (this.target.cloud - this.cloud) * k(38);
    this.precip += (this.target.precip - this.precip) * k(26);
    this.fogBank += (this.target.fogBank - this.fogBank) * k(30);
    this.windBase += (this.target.wind - this.windBase) * k(20);
    this.temperature += (this.target.temp - this.temperature) * k(150);

    // Visibility is easier to think about in metres than as an extinction, so
    // it eases in metres and the renderer converts it.
    const visTau = this.current === 'valleyFog' ? 45 : 30;
    this.visibility += (this.target.visibility - this.visibility) * k(visTau);

    // Wind direction wanders toward the new bearing without ever wrapping the
    // long way around.
    const angleDelta = Math.atan2(
      Math.sin(this.target.angle - this.windAngle),
      Math.cos(this.target.angle - this.windAngle),
    );
    this.windAngle += angleDelta * k(120);
    this.windAngleTarget = this.target.angle;

    // Gustiness, so the mountain never feels mechanical: two slow sines give a
    // base gust factor that rises and falls as weather fronts move through.
    const wobble = 1 + 0.12 * Math.sin(this.time * 0.37 + 1.1) + 0.06 * Math.sin(this.time * 1.13 + 2.3);
    this.windSpeed = Math.max(0, this.windBase * wobble);
    const gustWobble =
      1.3 + 0.16 * Math.sin(this.time * 0.9 + 0.4) + 0.1 * Math.sin(this.time * 2.3 + 2.8);
    this.windGust = Math.max(this.windSpeed, this.windSpeed * gustWobble);

    this.cloud = clamp(this.cloud, 0, 1);
    this.precip = clamp(this.precip, 0, 1);
    this.fogBank = clamp(this.fogBank, 0, 1);
    this.temperature = clamp(this.temperature, -30, 8);
    if (!Number.isFinite(this.visibility)) this.visibility = this.target.visibility;

    this._derive();
  }

  /// Everything downstream of the eased state: extinction, visibility, snowfall
  /// rate and the wind vector. Called from the constructor as well, so the very
  /// first frame already has all of them.
  _derive() {
    if (!Number.isFinite(this.windAngle)) this.windAngle = -2.1;
    if (!Number.isFinite(this.windBase)) this.windBase = this.target.wind;
    if (!Number.isFinite(this.temperature)) this.temperature = this.target.temp;
    if (!Number.isFinite(this.visibility)) this.visibility = this.target.visibility;

    this.extinction = 3.912 / Math.max(this.visibility, 40); // 1/m
    this.heightVisibility =
      this.fogBank > 0.15 ? 3.912 / (this.fogBank * FOG_BANK_EXTINCTION) : Infinity;
    this.visibilityNow = Math.min(this.visibility, this.heightVisibility);
    this.snowRate = Math.pow(clamp(this.precip, 0, 1), 1.12) * SNOW_RATE_AT_FULL;
    this.severity = clamp(
      Math.max(this.precip * 0.85, this.windSpeed / 30, 1 - this.visibilityNow / 7000),
      0,
      1,
    );

    // The direction the wind blows toward, and the bearing it comes from, which
    // is what a HUD or a snow reporter names it by.
    this.windX = Math.sin(this.windAngle);
    this.windZ = Math.cos(this.windAngle);
    const bearing = ((-this.windAngle * 180) / Math.PI + 360) % 360;
    this.windCompass = COMPASS[Math.round(bearing / 45) % 8];
    this.windBearing = bearing;

    // Cloud cover that the sky shader can use without the gust wobble.
    this.cloudCover = clamp(this.cloud, 0, 1);
    this.isStorm = this.current === 'storm' || this.current === 'blizzard';
    this.isSnowing = this.precip > 0.02;
  }

  /// A plain snapshot for the HUD and for anything that wants the weather
  /// without taking a dependency on the class.
  snapshot() {
    const regime = REGIMES[this.current];
    return {
      id: this.current,
      name: regime.name,
      short: regime.short,
      icon: regime.icon,
      announce: regime.announce,
      cloudCover: this.cloudCover ?? this.cloud,
      precipitation: this.precip,
      fogBank: this.fogBank,
      visibility: this.visibilityNow,
      windSpeed: this.windSpeed,
      windGust: this.windGust,
      windBearing: this.windBearing ?? 0,
      windCompass: this.windCompass ?? 'N',
      temperature: this.temperature,
      snowRate: this.snowRate,
      severity: this.severity,
      isStorm: this.isStorm ?? false,
    };
  }
}
