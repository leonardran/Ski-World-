// The snow surface as the weather leaves it.
//
// This is the coupling between the sky and the snow: weather decides how much
// falls, how hard the wind packs it, how much sun softens it and whether the
// night refreezes it. The result is a small set of numbers — fresh depth,
// surface state, softness — that the terrain shading reads for its sparkle and
// the skiing systems read for grip.
//
// Snowpack time runs compressed: a minute of real time is four hours of snow
// weather, so a single session shows a storm burying the mountain, the wind
// packing it down, and the sun turning it to spring slush. The real rates are
// kept in cm/h so the HUD can report honest snowfall numbers.
const SNOWPACK_TIME_SCALE = 240; // simulated seconds per real second

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

export class SnowConditions {
  constructor() {
    this.freshCm = 14; // loose snow lying on top right now
    this.baseCm = 78; // settled depth on the mountain
    this.newSnowCm = 18; // fallen in the last 24 simulated hours
    this.wetness = 0.12; // free water in the top layer, 0 dry .. 1 soaked
    this.packed = 0.35; // 0 loose .. 1 scoured and hard
    this.ageH = 2; // hours since the last significant snowfall
    this.surface = 'Packed snow';
    this.state = 'packed';
    this.softness = 0.55;
    this.meltRate = 0; // cm/h, for the HUD and for anything testing the surface
    this.accumulation = 0; // cm/h currently falling
  }

  update(dt, w) {
    const hours = (dt * SNOWPACK_TIME_SCALE) / 3600;
    if (hours <= 0) return;

    const fall = Math.max(0, w.snowRate);
    // Sun on a warm surface melts faster than air alone; cloud keeps it cold.
    const melt =
      Math.max(0, w.temperature - 0.5) * 0.22 +
      Math.max(0, w.temperature + 5) * (1 - w.cloudCover) * 0.05;
    const settling = this.freshCm * 0.09;

    this.freshCm = Math.max(0, this.freshCm + (fall - settling - melt) * hours);
    this.baseCm = clamp(this.baseCm + fall * hours * 0.42 - melt * hours * 0.2, 25, 280);
    this.newSnowCm = Math.max(0, this.newSnowCm + (fall - this.newSnowCm / 24) * hours);
    this.ageH += hours;
    this.accumulation = fall;
    this.meltRate = melt;

    // Wind scours the loose layer and packs what is left; the harder it blows,
    // the closer the surface gets to boilerplate.
    this.packed = clamp(
      this.packed + (clamp(w.windSpeed / 18, 0, 1) - this.packed) * Math.min(1, hours * 0.9),
      0,
      1,
    );

    // Warmth, direct sun and rain-free air all push water into the top layer;
    // cold and shade take it back out. A refreeze after a wet day is what
    // makes the mountain icy in the morning.
    const wetTarget =
      w.temperature > 1 ? 0.9 : w.temperature > -2 ? 0.35 : w.temperature > -8 ? 0.12 : 0.04;
    const sunSoften = (1 - w.cloudCover) * 0.06;
    this.wetness = clamp(
      this.wetness + (wetTarget + sunSoften - this.wetness) * Math.min(1, hours * 0.45),
      0,
      1,
    );

    this._classify(w);
  }

  _classify(w) {
    let state;
    let label;
    if (this.wetness > 0.6 && w.temperature > 0.5) {
      state = 'slush';
      label = 'Wet slush';
    } else if (this.wetness > 0.4 && w.temperature < -1) {
      state = 'crust';
      label = 'Icy crust';
    } else if (this.packed > 0.62 && this.freshCm > 6) {
      state = 'windblown';
      label = 'Wind-blown powder';
    } else if (this.packed > 0.62) {
      state = 'packed';
      label = 'Wind-packed';
    } else if (this.freshCm > 10) {
      state = 'powder';
      label = 'Deep powder';
    } else if (this.freshCm > 4) {
      state = 'powder';
      label = 'Powder';
    } else {
      state = 'packed';
      label = 'Packed snow';
    }
    this.state = state;
    this.surface = label;

    // How forgiving the surface is: deep loose snow is soft, boilerplate and
    // slush are not.
    this.softness = clamp(
      (this.freshCm / 18) * (1 - this.packed * 0.75) + (1 - this.wetness) * 0.15,
      0,
      1,
    );
  }

  snapshot() {
    return {
      surface: this.surface,
      state: this.state,
      freshCm: this.freshCm,
      baseCm: this.baseCm,
      newSnowCm: this.newSnowCm,
      wetness: this.wetness,
      packed: this.packed,
      softness: this.softness,
      meltRate: this.meltRate,
      accumulation: this.accumulation,
    };
  }
}
