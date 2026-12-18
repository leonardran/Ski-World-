// Ski World — bootstrap, state machine, input, loop
import * as THREE from '../vendor/three.module.js';
import { World } from './world.js';
import { Terrain } from './terrain.js';
import { Skier } from './skier.js';
import { HUD } from './hud.js';
import { TrailMarkers } from './trailmarkers.js';
import { SnowField, SNOW_COLORS } from './snow.js';
import { SkiTracks } from './tracks.js';
import { Checkpoints } from './checkpoints.js';
import { LiftNetwork } from './lifts/network.js';
import { LiftHud } from './lifts/liftHud.js';
import { Crowd } from './crowd.js';
import { GroomingFleet } from './groomers.js';
import { Progress, SHOP_ITEMS, SHOP_GROUPS } from './progress.js';
import { TrickRun, TRICKS } from './tricks.js';
import { flattenStationPads } from './lifts/pads.js';
import { MountainAudio } from './audio.js';
import { Tutorial } from './tutorial.js';

window.__errs = [];
window.addEventListener('error', (e) => {
  window.__errs.push(String(e && e.message ? e.message : e));
  console.error(e);
});

const dom = {
  canvas: document.getElementById('gl'),
  loading: document.getElementById('loading'),
  loadingText: document.getElementById('loading-text'),
  menu: document.getElementById('menu'),
  startBtn: document.getElementById('start'),
  hud: document.getElementById('hud'),
  crash: document.getElementById('crash'),
  crashReason: document.getElementById('crash-reason'),
  crashCheckpoint: document.getElementById('crash-checkpoint'),
  toast: document.getElementById('toast'),
  bigmap: document.getElementById('bigmap'),
  snowChip: document.getElementById('snow-chip'),
  snowName: document.getElementById('snow-name'),
  snowClock: document.getElementById('snow-clock'),
  snowWeather: document.getElementById('snow-weather'),
  snowTemp: document.getElementById('snow-temp'),
  homeTemp: document.getElementById('home-temp'),
  homeWeather: document.getElementById('home-weather'),
  homeClock: document.getElementById('home-clock'),
  homeClockTop: document.getElementById('home-clock-top'),
  homeLifts: document.getElementById('home-lifts'),
  xpChip: document.getElementById('xp-chip'),
  menuShop: document.getElementById('menu-shop'),
  menuXp: document.getElementById('menu-xp'),
  tricks: document.getElementById('tricks'),
  trickfeed: document.getElementById('trickfeed'),
  shop: document.getElementById('shop'),
  shopGrid: document.getElementById('shop-grid'),
  shopXp: document.getElementById('shop-xp'),
  shopClose: document.getElementById('shop-close'),
  walkRow: document.getElementById('walk-row'),
  soundToggle: document.getElementById('sound-toggle'),
  soundLabel: document.getElementById('sound-label'),
  menuSchool: document.getElementById('menu-school'),
  menuSchoolProgress: document.getElementById('menu-school-progress'),
  pause: document.getElementById('pause'),
  pauseRun: document.getElementById('pause-run'),
  pauseCheckpoint: document.getElementById('pause-checkpoint'),
  pauseSpeed: document.getElementById('pause-speed'),
  pauseDrop: document.getElementById('pause-drop'),
  pauseTricks: document.getElementById('pause-tricks'),
  pauseXp: document.getElementById('pause-xp'),
  pauseResume: document.getElementById('pause-resume'),
  pauseRestart: document.getElementById('pause-restart'),
  pauseMenu: document.getElementById('pause-menu'),
  lastRunCard: document.getElementById('last-run-card'),
  lastRunXp: document.getElementById('last-run-xp'),
  lastRunSpeed: document.getElementById('last-run-speed'),
  lastRunDrop: document.getElementById('last-run-drop'),
  lastRunTricks: document.getElementById('last-run-tricks'),
  lastRunBest: document.getElementById('last-run-best'),
};

const renderer = new THREE.WebGLRenderer({
  canvas: dom.canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 9000);

const terrain = new Terrain();
const world = new World(scene, terrain);
const skier = new Skier(scene, terrain, world);
const hud = new HUD(terrain, skier);
const tracks = new SkiTracks(scene, { terrain });
const liftHud = new LiftHud();
let liftNetwork = null;
const progress = new Progress();
const trickRun = new TrickRun();
const audio = new MountainAudio();
let shopOpen = false;
let paused = false;
let feedTimer = 0;
// this run: how fast, how far down, what landed, what it paid
const run = { topSpeed: 0, high: 0, low: 0, tricks: 0, xp: 0, checkpoints: 0 };
let wasWalking = false;
let walkToastAt = 0;
let wasCrashed = false;
let lastLiftState = 'ski';
let crowd = null;
let groomers = null;
let tutorial = null;

let state = 'loading'; // loading -> menu -> riding
let crashShown = false;
let jumpRequested = false;
let snow = null;
let checkpoints = null;
let toastTimer = 0;

/* ---------------------------------------------------------------- input */

const keys = Object.create(null);

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys[e.code] = true;
  const code = e.code;

  if (code === 'KeyO' && state !== 'loading') {
    toggleSound();
    e.preventDefault();
    return;
  }
  if (code === 'KeyB' && state !== 'loading') {
    // from the pause the shop takes over the screen
    if (paused) togglePause();
    if (shopOpen) closeShop();
    else openShop();
    e.preventDefault();
    return;
  }
  if (code === 'Escape') {
    if (shopOpen) {
      closeShop();
      return;
    }
    if (dom.bigmap.classList.contains('on')) {
      toggleBigMap();
      return;
    }
    if (state === 'riding' || state === 'tutorial') {
      togglePause();
      return;
    }
  }
  if ((code === 'KeyP' || code === 'Pause') && !shopOpen &&
      (state === 'riding' || state === 'tutorial')) {
    togglePause();
    e.preventDefault();
    return;
  }
  if (paused) {
    // the resort holds still: nothing else acts until you resume
    return;
  }
  if (state === 'menu' && !shopOpen && (code === 'Enter' || code === 'Space')) {
    startGame();
    e.preventDefault();
    return;
  }
  if (state === 'menu' && !shopOpen && code === 'KeyT') {
    startTutorial();
    e.preventDefault();
    return;
  }
  const playing = state === 'riding' || state === 'tutorial';
  if (code === 'KeyM' && playing && !shopOpen) {
    toggleBigMap();
    e.preventDefault();
    return;
  }
  if (code.startsWith('Digit') && playing && !shopOpen) {
    const trick = TRICKS.find((t) => t.key === code.slice(5));
    if (trick) {
      triggerTrick(trick);
      e.preventDefault();
      return;
    }
  }
  if (playing) {
    if (code === 'KeyC') skier.cameraMode = skier.cameraMode === 0 ? 1 : 0;
    else if (code === 'KeyR') restartRun();
    else if (code === 'KeyN' && liftHud) {
      liftHud.toggle();
      e.preventDefault();
    } else if (code === 'KeyE' && liftNetwork) {
      liftNetwork.interact();
      e.preventDefault();
    } else if (code === 'KeyV' && liftNetwork) {
      liftNetwork.toggleView();
      e.preventDefault();
    } else if (code === 'KeyX' && liftNetwork && liftNetwork.player.state === 'ride') {
      liftNetwork.toggleSpeed();
      e.preventDefault();
    } else if (code === 'Space') {
      jumpRequested = true;
      e.preventDefault();
    }
  }
});

window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
});

function getInput() {
  const leanKeys = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const tuckKeys = !!(keys.KeyW || keys.ArrowUp);
  const brakeKeys = !!(keys.KeyS || keys.ArrowDown);
  const look = {
    x: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0),
    y: (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0),
  };
  return { lean: leanKeys, tuck: tuckKeys, brake: brakeKeys, jump: jumpRequested, look };
}

/* ----------------------------------------------------------------- sound */

function updateSoundUi() {
  if (!dom.soundToggle) return;
  const muted = audio.muted;
  dom.soundToggle.classList.toggle('muted', muted);
  dom.soundToggle.setAttribute('aria-pressed', muted ? 'true' : 'false');
  if (dom.soundLabel) dom.soundLabel.textContent = muted ? 'Sound off' : 'Sound on';
}

function toggleSound() {
  const muted = audio.toggle();
  if (!muted) audio.start();
  updateSoundUi();
  if (audio.started) audio.event('click');
}

if (dom.soundToggle) {
  dom.soundToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSound();
  });
}
updateSoundUi();

/* ---------------------------------------------------------------- state */

function startGame() {
  audio.start();
  audio.event('start');
  dom.menu.classList.add('hidden');
  hud.show();
  if (checkpoints) checkpoints.reset();
  if (dom.pause) dom.pause.classList.remove('on');
  paused = false;
  restartRun();
  resetRunStats();
  state = 'riding';
  skier.cameraSnap = true;
}

// Drop back in at the last checkpoint passed, or at the summit before any.
function restartRun() {
  if (tutorial && tutorial.active) {
    if (liftNetwork && liftNetwork.player.state !== 'ski') liftNetwork.abandon();
    tutorial.restart();
    crashShown = false;
    wasCrashed = false;
    lastLiftState = 'ski';
    dom.crash.classList.remove('on');
    state = 'tutorial';
    return;
  }
  if (liftNetwork && liftNetwork.player.state !== 'ski') liftNetwork.abandon();
  skier.reset(true, checkpoints ? checkpoints.spawn() : null);
  crashShown = false;
  wasCrashed = false;
  lastLiftState = 'ski';
  dom.crash.classList.remove('on');
  state = 'riding';
}

/* --------------------------------------------------------------- school */

function updateSchoolMenu() {
  if (!tutorial) return;
  if (dom.menuSchoolProgress) dom.menuSchoolProgress.textContent = tutorial.progressLabel();
  if (dom.menuSchool) dom.menuSchool.classList.toggle('done', tutorial.allComplete());
}

function startTutorial() {
  if (!tutorial) return;
  audio.start();
  audio.event('start');
  if (shopOpen) closeShop();
  paused = false;
  if (dom.pause) dom.pause.classList.remove('on');
  dom.menu.classList.add('hidden');
  hud.show();
  state = 'tutorial';
  tutorial.startNext();
  resetRunStats();
  skier.cameraSnap = true;
  updateSchoolMenu();
}

function exitTutorial() {
  if (tutorial) tutorial.stop();
  if (liftNetwork && liftNetwork.player.state !== 'ski') liftNetwork.abandon();
  state = 'menu';
  dom.menu.classList.remove('hidden');
  hud.hide();
  skier.root.visible = false;
  skier.reset();
  dom.crash.classList.remove('on');
  updateSchoolMenu();
}

function finishTutorial() {
  if (tutorial) tutorial.stop();
  state = 'riding';
  dom.menu.classList.add('hidden');
  hud.show();
  updateSchoolMenu();
}

function showToast(text) {
  if (!dom.toast) return;
  dom.toast.textContent = text;
  dom.toast.classList.add('on');
  toastTimer = 2.4;
}

/* --------------------------------------------------------------- tricks */

function updateXp() {
  const n = progress.balance.toLocaleString('en-US');
  if (dom.xpChip) dom.xpChip.textContent = n;
  if (dom.menuXp) dom.menuXp.textContent = n + ' XP';
  if (dom.shopXp) dom.shopXp.textContent = n;
}

function applyProgress() {
  skier.applyGear(progress.mods());
  skier.setLook(progress.look());
}

/* ---------------------------------------------------------------- pause */

function renderLastRun() {
  if (!dom.lastRunCard) return;
  const last = progress.lastRun;
  if (!last) {
    dom.lastRunCard.classList.add('off');
    return;
  }
  dom.lastRunCard.classList.remove('off');
  if (dom.lastRunXp) dom.lastRunXp.textContent = `+${last.xp} XP`;
  if (dom.lastRunSpeed) dom.lastRunSpeed.textContent = String(last.topSpeed);
  if (dom.lastRunDrop) dom.lastRunDrop.textContent = String(last.drop);
  if (dom.lastRunTricks) dom.lastRunTricks.textContent = String(last.tricks);
  if (dom.lastRunBest) dom.lastRunBest.textContent = `Best ${progress.bestSpeed} km/h`;
}

function resetRunStats() {
  run.topSpeed = 0;
  run.high = skier.altitude;
  run.low = skier.altitude;
  run.tricks = 0;
  run.xp = 0;
  run.checkpoints = 0;
}

function updatePauseStats() {
  if (!dom.pause) return;
  const info = terrain.runInfoAt(skier.pos.x, skier.pos.z);
  if (dom.pauseRun) dom.pauseRun.textContent = info ? info.run.name : 'Off-piste';
  if (dom.pauseCheckpoint) {
    dom.pauseCheckpoint.textContent = checkpoints && checkpoints.passed > 0
      ? `checkpoint ${checkpoints.passed} of ${checkpoints.count}`
      : 'the summit';
  }
  if (dom.pauseSpeed) dom.pauseSpeed.textContent = String(Math.round(run.topSpeed));
  if (dom.pauseDrop) dom.pauseDrop.textContent = String(Math.max(0, Math.round(run.high - run.low)));
  if (dom.pauseTricks) dom.pauseTricks.textContent = String(run.tricks);
  if (dom.pauseXp) dom.pauseXp.textContent = String(run.xp);
}

function togglePause() {
  if (state !== 'riding' && state !== 'tutorial') return;
  paused = !paused;
  if (paused) {
    updatePauseStats();
    if (dom.pause) dom.pause.classList.add('on');
  } else if (dom.pause) {
    dom.pause.classList.remove('on');
  }
}

// leave the mountain for the resort: the menu, with the lifts still turning
function backToResort() {
  progress.recordRun({
    topSpeed: run.topSpeed,
    drop: run.high - run.low,
    tricks: run.tricks,
    xp: run.xp,
  });
  renderLastRun();
  paused = false;
  if (dom.pause) dom.pause.classList.remove('on');
  dom.crash.classList.remove('on');
  crashShown = false;
  wasCrashed = false;
  if (tutorial && tutorial.active) tutorial.stop();
  if (liftNetwork && liftNetwork.player.state !== 'ski') liftNetwork.abandon();
  skier.reset();
  skier.root.visible = false;
  state = 'menu';
  hud.hide();
  dom.menu.classList.remove('hidden');
  updateSchoolMenu();
  updateHomeHud(1);
}

function buildTrickBar() {
  if (!dom.tricks) return;
  dom.tricks.innerHTML = TRICKS.map((trick) =>
    `<button class="trick" data-trick="${trick.id}" title="${trick.label} · ${trick.xp} XP">`
    + `<b>${trick.name}</b><span>${trick.key}</span></button>`
  ).join('');
}

function showFeed(text, kind = '') {
  if (!dom.trickfeed) return;
  dom.trickfeed.textContent = text;
  dom.trickfeed.className = kind ? 'on ' + kind : 'on';
  feedTimer = 2.2;
}

function triggerTrick(trick) {
  if (!trick || state !== 'riding' || shopOpen || paused) return;
  if (liftNetwork && liftNetwork.player.state !== 'ski') return;
  if (skier.crashed) return;
  // on the snow the trick pops you off it first
  if (skier.grounded) jumpRequested = true;
  trickRun.start(trick);
  showFeed(trickRun.label || trick.label, 'trick');
}

/* ----------------------------------------------------------------- shop */

function renderShop() {
  if (!dom.shopGrid) return;

  const renderItem = (item) => {
    const owned = progress.owns(item.id);
    const worn = progress.isEquipped(item.id);
    const wearable = item.kind !== 'gear';
    let label = 'Buy';
    let cls = '';
    if (owned) {
      if (worn) {
        label = wearable ? 'Worn' : 'Owned';
        cls = 'worn';
      } else if (wearable) {
        label = 'Wear';
      } else {
        label = 'Owned';
        cls = 'worn';
      }
    } else if (progress.balance < item.cost) {
      cls = 'off';
    }
    return `<div class="shop-item${owned ? ' owned' : ''}">
      <div class="si-top"><span class="si-name">${item.name}</span>
      <span class="si-cost">${owned ? 'owned' : item.cost + ' XP'}</span></div>
      <div class="si-desc">${item.desc}</div>
      <button data-shop="${item.id}" class="${cls}">${label}</button>
    </div>`;
  };

  dom.shopGrid.innerHTML = SHOP_GROUPS.map((group) => {
    const items = SHOP_ITEMS.filter((item) => group.kinds.includes(item.kind));
    if (!items.length) return '';
    return `<div class="shop-group">
      <div class="shop-group-head"><span>${group.label}</span><em>${items.length} items</em></div>
      <div class="shop-group-grid">${items.map(renderItem).join('')}</div>
    </div>`;
  }).join('');
  updateXp();
}

function openShop() {
  if (state === 'loading' || !dom.shop) return;
  shopOpen = true;
  renderShop();
  dom.shop.classList.add('on');
}

function closeShop() {
  shopOpen = false;
  if (dom.shop) dom.shop.classList.remove('on');
}

function toggleBigMap() {
  dom.bigmap.classList.toggle('on');
  hud.setBigMapOpen(dom.bigmap.classList.contains('on'));
}

dom.startBtn.addEventListener('click', startGame);
dom.canvas.addEventListener('click', () => {
  if (state === 'menu') startGame();
});
dom.menu.addEventListener('click', (e) => {
  if (state !== 'menu') return;
  if (e.target.closest('button, a, kbd')) return;
  startGame();
});
dom.bigmap.addEventListener('click', (e) => {
  if (e.target === dom.bigmap) toggleBigMap();
});
if (dom.tricks) {
  dom.tricks.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-trick]');
    if (!btn) return;
    triggerTrick(TRICKS.find((t) => t.id === btn.dataset.trick));
    btn.blur();
  });
}
if (dom.menuShop) {
  dom.menuShop.addEventListener('click', (e) => {
    e.stopPropagation();
    openShop();
  });
}
if (dom.menuSchool) {
  dom.menuSchool.addEventListener('click', (e) => {
    e.stopPropagation();
    startTutorial();
  });
}
if (dom.pauseResume) {
  dom.pauseResume.addEventListener('click', () => {
    if (paused) togglePause();
  });
}
if (dom.pauseRestart) {
  dom.pauseRestart.addEventListener('click', () => {
    paused = false;
    if (dom.pause) dom.pause.classList.remove('on');
    restartRun();
  });
}
if (dom.pauseMenu) dom.pauseMenu.addEventListener('click', backToResort);
if (dom.shopClose) dom.shopClose.addEventListener('click', closeShop);
if (dom.shop) {
  dom.shop.addEventListener('click', (e) => {
    if (e.target === dom.shop) closeShop();
  });
}
if (dom.shopGrid) {
  dom.shopGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-shop]');
    if (!btn) return;
    audio.event('click');
    const id = btn.dataset.shop;
    const item = progress.item(id);
    if (!item) return;
    if (progress.owns(id)) {
      if (progress.equip(id)) showToast(`${item.name} on`);
    } else if (progress.buy(id)) {
      showToast(`Bought ${item.name} · −${item.cost} XP`);
    } else {
      showToast('Not enough XP — land some tricks first');
    }
    applyProgress();
    renderShop();
    updateXp();
  });
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ------------------------------------------------------------- menu cam */

const menuFocus = new THREE.Vector3(-140, 1180, -1050);
let menuTime = 0;

function updateMenuCamera(dt) {
  menuTime += dt;
  const a = menuTime * 0.055 - 0.7;
  const r = 560;
  const x = menuFocus.x + Math.cos(a) * r;
  const z = menuFocus.z + Math.sin(a) * r;
  let y = menuFocus.y + 330 + Math.sin(menuTime * 0.12) * 45;
  const gy = terrain.heightAt(x, z) + 90;
  if (y < gy) y = gy;
  camera.position.set(x, y, z);
  camera.lookAt(menuFocus.x, menuFocus.y - 40, menuFocus.z);
  if (Math.abs(camera.fov - 56) > 0.01) {
    camera.fov = 56;
    camera.updateProjectionMatrix();
  }
}

/* ----------------------------------------------------------------- boot */

function boot() {
  try {
    // The lift stations are graded level before the mesh is built, so the
    // cabins, the platforms and the queuing crowds share one surface.
    terrain.padFlattener = flattenStationPads;
    world.build();
    liftNetwork = new LiftNetwork(scene, terrain, skier);
    liftNetwork.build();
    liftHud.init();
    liftHud.onSpeed = () => liftNetwork.toggleSpeed();
    liftNetwork.ui = (snapshot) => {
      if (state === 'riding') liftHud.update(snapshot);
      else liftHud.hide();
    };
    checkpoints = new Checkpoints(scene, terrain);
    // The snowpack is simulated over the finished terrain and drives both the
    // skier's handling and the surface shading.
    snow = new SnowField(terrain);
    snow.patch(terrain.mesh.material);
    skier.snow = snow;
    tracks.snow = snow;
    // Piste furniture is laid on the finished, carved runs, so the boundary
    // poles, signs and markers follow the graded trail exactly.
    groomers = new GroomingFleet(scene, terrain, snow);
    groomers.build();
    const trailMarkers = new TrailMarkers(scene, terrain);
    trailMarkers.build();
    hud.init();
    skier.reset();
    applyProgress();
    buildTrickBar();
    renderShop();
    updateXp();
    renderLastRun();

    // The rest of the resort: freeriders on every piste and ski-school
    // classes on the beginner slopes, built once the runs are graded.
    crowd = new Crowd(scene, terrain, skier);
    crowd.build();

    // The player's own ski school, taught on the same beginner slopes.
    tutorial = new Tutorial(scene, terrain, skier, liftNetwork, {
      onComplete: (lesson) => {
        audio.event('checkpoint');
        progress.addXp(60);
        updateXp();
        updateSchoolMenu();
        showToast(`Class complete · ${lesson.title} · +60 XP`);
      },
      onExit: () => exitTutorial(),
      onFinish: () => finishTutorial(),
    });
    tutorial.initUi();
    updateSchoolMenu();


    skier.root.visible = false;
    dom.loading.classList.add('hidden');
    dom.menu.classList.remove('hidden');
    state = 'menu';
    updateHomeHud(1);

    // Debug hooks, used to read the mountain and drive the skier from the
    // console while tuning the map.
    window.__ski = {
      terrain, world, skier, snow, hud, camera, scene, renderer, keys,
      lifts: liftNetwork,
      crowd,
      groomers,
      tutorial,
      input: getInput,
      get state() { return state; },
      step(n = 60) {
        const input = getInput();
        for (let i = 0; i < n; i++) skier.update(1 / 60, input, camera);
        return {
          speed: skier.speedKmh,
          pos: skier.pos.toArray().map((v) => Math.round(v * 100) / 100),
          heading: skier.heading,
          crashed: skier.crashed,
          surface: skier.surface,
        };
      },
    };
  } catch (err) {
    console.error(err);
    dom.loadingText.textContent = 'Failed to build the mountain — see console';
  }
}

requestAnimationFrame(() => requestAnimationFrame(boot));

/* ----------------------------------------------------------------- loop */

const clock = new THREE.Clock();
let snowHudTimer = 0;
let homeHudTimer = 0;

function updateHomeHud(dt) {
  if (!dom.homeTemp) return;
  homeHudTimer += dt;
  if (homeHudTimer < 0.35) return;
  homeHudTimer = 0;
  if (snow) {
    dom.homeTemp.textContent = snow.temperatureLabel;
    dom.homeWeather.textContent = snow.weatherLabel;
    dom.homeClock.textContent = `${snow.clockLabel} · village time`;
    if (dom.homeClockTop) dom.homeClockTop.textContent = snow.clockLabel;
  }
  if (liftNetwork && dom.homeLifts) {
    dom.homeLifts.textContent = String(liftNetwork.cableways.length);
  }
}

function updateSnowHud(dt) {
  if (!snow || !dom.snowName) return;
  snowHudTimer += dt;
  if (snowHudTimer < 0.2) return;
  snowHudTimer = 0;
  const s = skier.snowState || snow.sample(skier.pos.x, skier.pos.z);
  dom.snowName.textContent = s.label;
  dom.snowChip.style.background = SNOW_COLORS[s.type];
  dom.snowClock.textContent = snow.clockLabel;
  dom.snowWeather.textContent = snow.weatherLabel;
  dom.snowTemp.textContent = snow.temperatureLabel;
  dom.snowWeather.title = snow.weatherDetail;
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 20);

  if (paused) {
    renderer.render(scene, camera);
    return;
  }

  if (snow) snow.update(dt);
  if (crowd) crowd.update(dt);
  if (groomers) groomers.update(dt);

  if (state === 'menu' || state === 'loading') {
    if (state === 'menu') {
      updateMenuCamera(dt);
      updateHomeHud(dt);
    }
    if (liftNetwork) liftNetwork.update(dt, { look: { x: 0, y: 0 } }, camera);
    world.update(dt, camera, menuFocus);
  } else {
    const input = getInput();
    const onLift = liftNetwork && liftNetwork.player.state !== 'ski';
    if (!onLift) {
      skier.update(dt, input, camera);
      tracks.update(dt, skier);
      const landed = trickRun.update(dt, skier);
      if (landed) {
        audio.event(landed.xp > 0 ? 'trick' : 'wipeout');
        if (landed.xp > 0) {
          progress.addXp(landed.xp);
          updateXp();
          run.xp += landed.xp;
          run.tricks += landed.names.length;
          showFeed(`+${landed.xp} XP · ${landed.names.join(' · ')}`, 'good');
        } else if (landed.crashed) {
          showFeed('Wiped out — no XP', 'bad');
        } else {
          showFeed('Not landed — no XP', 'bad');
        }
      } else if (trickRun.active) {
        showFeed(trickRun.label, 'trick');
      }
    } else {
      skier.spray.update(dt);
    }
    jumpRequested = false;
    const walking = !onLift && !!skier.walking;
    if (dom.walkRow) dom.walkRow.classList.toggle('on', walking);
    if (walking && !wasWalking) {
      const now = performance.now();
      if (now - walkToastAt > 12000) {
        walkToastAt = now;
        showToast('Ground levels out — walk with W');
      }
    }
    wasWalking = walking;
    if (!onLift && skier.crashed && !wasCrashed) {
      wasCrashed = true;
      audio.event('crash');
    }
    if (liftNetwork) liftNetwork.update(dt, input, camera);
    if (tutorial && tutorial.active) tutorial.update(dt, skier, liftNetwork);
    const liftState = liftNetwork ? liftNetwork.player.state : 'ski';
    if (liftState !== lastLiftState) {
      if (liftState === 'ride') audio.event('board');
      else if (lastLiftState === 'ride' && liftState === 'ski') audio.event('unload');
      lastLiftState = liftState;
    }
    world.update(dt, camera, onLift ? liftNetwork.focus : skier.pos);
    if (!onLift && !skier.crashed) {
      run.topSpeed = Math.max(run.topSpeed, skier.speedKmh);
      run.high = Math.max(run.high, skier.altitude);
      run.low = Math.min(run.low, skier.altitude);
    }
    if (dom.tricks) dom.tricks.classList.toggle('off', state === 'tutorial');
    hud.update(dt);
    updateSnowHud(dt);
    if (onLift) {
      // a skier in a cabin is not falling anywhere
    } else if (skier.crashed) {
      if (!crashShown && skier.crashTime > 1.3) {
        crashShown = true;
        dom.crashReason.textContent = skier.crashReason;
        if (dom.crashCheckpoint) {
          dom.crashCheckpoint.textContent = checkpoints && checkpoints.passed > 0
            ? `checkpoint ${checkpoints.passed} of ${checkpoints.count}`
            : 'the summit';
        }
        dom.crash.classList.add('on');
      }
      // the fall plays out, then the skier drops back in at the checkpoint
      if (crashShown && skier.crashTime > 3.8) restartRun();
    } else if (checkpoints) {
      const cp = !(tutorial && tutorial.active) ? checkpoints.update(skier.pos) : null;
      if (cp) {
        run.checkpoints = cp.index;
        audio.event('checkpoint');
        showToast(`Checkpoint ${cp.index} of ${checkpoints.count}`);
      }
    }
  }

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0 && dom.toast) dom.toast.classList.remove('on');
  }
  if (feedTimer > 0) {
    feedTimer -= dt;
    if (feedTimer <= 0 && dom.trickfeed) dom.trickfeed.className = '';
  }

  audio.update(dt, {
    skier,
    mode: state,
    onLift: !!(liftNetwork && liftNetwork.player.state !== 'ski'),
  });

  renderer.render(scene, camera);
}

frame();