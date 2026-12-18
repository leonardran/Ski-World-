// Ski World — XP and the gear shop
//
// Tricks earn XP; XP buys kit in the village shop. What you own and wear is
// kept on the device, so the next run starts with the kit bought yesterday.
//
// Suits, goggles, skis, boots and helmets are worn one at a time. Poles,
// bindings and wax are always on the mountain. Only the worn skis, boots and
// helmet change handling; a suit or a lens is pure style.

const STORAGE_KEY = 'skiworld.progress.v1';

const EQUIP_SLOTS = ['suit', 'goggles', 'skis', 'boots', 'helmet'];

export const SHOP_GROUPS = [
  { id: 'suits', label: 'Suits', kinds: ['suit'] },
  { id: 'goggles', label: 'Goggles', kinds: ['goggles'] },
  { id: 'skis', label: 'Skis', kinds: ['skis'] },
  { id: 'boots', label: 'Boots', kinds: ['boots'] },
  { id: 'helmets', label: 'Helmets', kinds: ['helmet'] },
  { id: 'accessories', label: 'Poles, bindings & wax', kinds: ['gear'] },
];

export const SHOP_ITEMS = [
  /* ---------------------------------------------------------------- suits */
  {
    id: 'suit-blue', kind: 'suit', name: 'Ice-blue suit', cost: 120,
    desc: 'A blue racing suit with white trim.',
    look: { jacket: 0x2f6fd0, pants: 0x1b2634 },
  },
  {
    id: 'suit-yellow', kind: 'suit', name: 'Sunrise suit', cost: 120,
    desc: 'Bright yellow: easy to spot from the lift.',
    look: { jacket: 0xf2b81f, pants: 0x2b2f36 },
  },
  {
    id: 'suit-black', kind: 'suit', name: 'Midnight suit', cost: 180,
    desc: 'All black, for the first lift of the morning.',
    look: { jacket: 0x23272e, pants: 0x171a1f },
  },
  {
    id: 'suit-red', kind: 'suit', name: 'Scarlet suit', cost: 160,
    desc: 'Bright scarlet, easy to spot in the lift queue.',
    look: { jacket: 0xd8322a, pants: 0x242b34 },
  },
  {
    id: 'suit-teal', kind: 'suit', name: 'Glacier suit', cost: 180,
    desc: 'Glacier teal with pale blue panels.',
    look: { jacket: 0x1e8e88, pants: 0x1d3033 },
  },
  {
    id: 'suit-violet', kind: 'suit', name: 'Twilight suit', cost: 220,
    desc: 'Violet and indigo for the last run of the day.',
    look: { jacket: 0x6f5bd6, pants: 0x2a2834 },
  },

  /* -------------------------------------------------------------- goggles */
  {
    id: 'goggles-gold', kind: 'goggles', name: 'Gold goggles', cost: 200,
    desc: 'Mirrored gold lens. Pure style.',
    look: { goggles: 0xffc23a },
  },
  {
    id: 'goggles-rose', kind: 'goggles', name: 'Rose lens', cost: 200,
    desc: 'Warm rose lens for flat afternoon light.',
    look: { goggles: 0xff7a8a },
  },
  {
    id: 'goggles-amber', kind: 'goggles', name: 'Amber lens', cost: 180,
    desc: 'Amber lens for storm light and low sun.',
    look: { goggles: 0xffa42a },
  },
  {
    id: 'goggles-green', kind: 'goggles', name: 'Green mirror', cost: 180,
    desc: 'A green mirror that throws the light back.',
    look: { goggles: 0x5ee08a },
  },
  {
    id: 'goggles-storm', kind: 'goggles', name: 'Storm lens', cost: 240,
    desc: 'High contrast in flat light and snow showers.',
    look: { goggles: 0xe4b453 },
  },
  {
    id: 'goggles-ice', kind: 'goggles', name: 'Ice-blue mirror', cost: 220,
    desc: 'A cold blue mirror, sharp against a white sky.',
    look: { goggles: 0xaee6ff },
  },

  /* ------------------------------------------------------------------ skis */
  {
    id: 'skis-allmountain', kind: 'skis', name: 'All-mountain skis', cost: 240,
    desc: 'One ski for the whole mountain: 12% more float, no piste penalty.',
    mods: { powder: 1.12 },
    look: { skis: 0x2f6fd0 },
  },
  {
    id: 'skis-powder', kind: 'skis', name: 'Powder skis', cost: 380,
    desc: 'Fat boards: 20% more float in deep snow, a little slower on piste.',
    mods: { powder: 1.2, drag: 1.03 },
    look: { skis: 0x2f6fd0 },
  },
  {
    id: 'skis-slalom', kind: 'skis', name: 'Slalom skis', cost: 340,
    desc: 'Quick edge to edge: 10% more grip through a tight carve.',
    mods: { grip: 1.1 },
    look: { skis: 0xf0b52c },
  },
  {
    id: 'skis-race', kind: 'skis', name: 'Race skis', cost: 420,
    desc: 'Sharper edge: 15% more grip in a full carve.',
    mods: { grip: 1.15 },
    look: { skis: 0xd43224 },
  },
  {
    id: 'skis-touring', kind: 'skis', name: 'Touring skis', cost: 300,
    desc: 'Light boards for the long climb: 5% less drag.',
    mods: { drag: 0.95 },
    look: { skis: 0xd4dce4 },
  },
  {
    id: 'skis-freeride', kind: 'skis', name: 'Freeride skis', cost: 460,
    desc: 'Big-mountain boards: 30% more float, a little slower to roll over.',
    mods: { powder: 1.3, drag: 1.04 },
    look: { skis: 0x2f8f6b },
  },

  /* ----------------------------------------------------------------- boots */
  {
    id: 'boots-soft', kind: 'boots', name: 'Soft boots', cost: 100,
    desc: 'Comfortable all day and 2% less drag.',
    mods: { drag: 0.98 },
    look: { boots: 0x2a2f36 },
  },
  {
    id: 'boots-stiff', kind: 'boots', name: 'Stiff boots', cost: 260,
    desc: 'Drive the edge harder: 8% more grip.',
    mods: { grip: 1.08 },
    look: { boots: 0x161a1f },
  },
  {
    id: 'boots-race', kind: 'boots', name: 'Race boots', cost: 340,
    desc: 'Race boots: 12% more grip through the carve.',
    mods: { grip: 1.12 },
    look: { boots: 0xc7392c },
  },

  /* --------------------------------------------------------------- helmets */
  {
    id: 'helmet-visor', kind: 'helmet', name: 'Visor helmet', cost: 240,
    desc: 'A flip-down visor for flat light: 4% less drag.',
    mods: { drag: 0.96 },
    look: { helmet: 0x1f2933 },
  },
  {
    id: 'helmet-aero', kind: 'helmet', name: 'Aero helmet', cost: 300,
    desc: '8% less drag at speed.',
    mods: { drag: 0.92 },
    look: { helmet: 0xe9eff6 },
  },
  {
    id: 'helmet-carbon', kind: 'helmet', name: 'Carbon helmet', cost: 460,
    desc: 'Carbon shell: 10% less drag and a matte finish.',
    mods: { drag: 0.9 },
    look: { helmet: 0x15181d },
  },

  /* ------------------------------------------------------------ accessories */
  {
    id: 'poles-carbon', kind: 'gear', name: 'Carbon poles', cost: 140,
    desc: 'Lighter swing: 3% less drag. Always on.',
    mods: { drag: 0.97 },
  },
  {
    id: 'bindings-race', kind: 'gear', name: 'Race bindings', cost: 240,
    desc: 'A tighter connection: 5% more grip. Always on.',
    mods: { grip: 1.05 },
  },
  {
    id: 'wax-fluoro', kind: 'gear', name: 'Fluoro wax', cost: 180,
    desc: 'A cold-weather wax: 4% faster on groomed snow. Always on.',
    mods: { drag: 0.96 },
  },
  {
    id: 'edge-tool', kind: 'gear', name: 'Diamond edge tool', cost: 200,
    desc: 'A sharp edge in every turn: 4% more grip. Always on.',
    mods: { grip: 1.04 },
  },
];

export class Progress {
  constructor() {
    this.xp = 0;
    this.owned = new Set();
    this.equipped = {};
    for (const slot of EQUIP_SLOTS) this.equipped[slot] = null;
    this.lastRun = null;     // the last finished run, for the resort screen
    this.bestSpeed = 0;      // the fastest this device has been
    this.load();
  }

  get balance() { return this.xp; }

  item(id) {
    for (const item of SHOP_ITEMS) if (item.id === id) return item;
    return null;
  }

  owns(id) { return this.owned.has(id); }

  isEquipped(id) {
    const item = this.item(id);
    if (!item) return false;
    return this.equipped[item.kind] === id;
  }

  // keep a finished run for the resort screen and the best speed on this device
  recordRun(stats) {
    if (!stats) return;
    const speed = Math.round(stats.topSpeed || 0);
    if (typeof this.bestSpeed !== 'number') this.bestSpeed = 0;
    this.lastRun = {
      topSpeed: speed,
      drop: Math.max(0, Math.round(stats.drop || 0)),
      tricks: Math.max(0, Math.round(stats.tricks || 0)),
      xp: Math.max(0, Math.round(stats.xp || 0)),
    };
    if (speed > this.bestSpeed) this.bestSpeed = speed;
    this.save();
  }

  addXp(n) {
    if (!(n > 0)) return;
    this.xp += Math.round(n);
    this.save();
  }

  buy(id) {
    const item = this.item(id);
    if (!item || this.owns(id) || this.xp < item.cost) return false;
    this.xp -= item.cost;
    this.owned.add(id);
    // Anything wearable is put on straight away; accessories are always on.
    if (item.kind !== 'gear') this.equipped[item.kind] = id;
    this.save();
    return true;
  }

  equip(id) {
    const item = this.item(id);
    if (!item || !this.owns(id) || item.kind === 'gear') return false;
    this.equipped[item.kind] = id;
    this.save();
    return true;
  }

  // the handling modifiers of the worn kit and every owned accessory
  mods() {
    const mods = { grip: 1, powder: 1, drag: 1 };
    for (const id of this.owned) {
      const item = this.item(id);
      if (!item || !item.mods) continue;
      if (item.kind !== 'gear' && this.equipped[item.kind] !== id) continue;
      for (const key in item.mods) mods[key] = (mods[key] || 1) * item.mods[key];
    }
    return mods;
  }

  // the colours of the kit being worn
  look() {
    const look = {
      jacket: 0xd9472f,
      goggles: 0x6cc8ff,
      skis: 0xf0b52c,
      boots: 0x1a1d23,
      helmet: 0xf3f6fa,
    };
    for (const slot of EQUIP_SLOTS) {
      const item = this.item(this.equipped[slot]);
      if (item && item.look) Object.assign(look, item.look);
    }
    return look;
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.xp === 'number') this.xp = data.xp;
      if (typeof data.bestSpeed === 'number') this.bestSpeed = data.bestSpeed;
      if (data.lastRun && typeof data.lastRun === 'object') {
        this.lastRun = {
          topSpeed: Number(data.lastRun.topSpeed) || 0,
          drop: Number(data.lastRun.drop) || 0,
          tricks: Number(data.lastRun.tricks) || 0,
          xp: Number(data.lastRun.xp) || 0,
        };
      }
      if (Array.isArray(data.owned)) {
        for (const id of data.owned) if (this.item(id)) this.owned.add(id);
      }
      if (data.equipped) {
        for (const slot of EQUIP_SLOTS) {
          const id = data.equipped[slot];
          const item = this.item(id);
          if (item && item.kind === slot) this.equipped[slot] = id;
        }
      }
      // Older saves kept skis, boots and helmets as always-on gear. Put the
      // first owned item of each slot back on so their handling is kept.
      for (const slot of ['skis', 'boots', 'helmet']) {
        if (this.equipped[slot]) continue;
        for (const id of this.owned) {
          const item = this.item(id);
          if (item && item.kind === slot) {
            this.equipped[slot] = id;
            break;
          }
        }
      }
    } catch (err) {
      // no saved progress (or no storage): start from the top of the ladder
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        xp: this.xp,
        owned: [...this.owned],
        equipped: this.equipped,
        lastRun: this.lastRun,
        bestSpeed: this.bestSpeed,
      }));
    } catch (err) {
      // the game keeps running without storage
    }
  }
}
