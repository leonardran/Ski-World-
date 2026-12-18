// Ski World — the lift network HUD: prompts at the platform, the ride
// banner with the next station and progress, and the network panel.

import { PLATFORMS } from './liftData.js';

function el(id) {
  return document.getElementById(id);
}

export class LiftHud {
  constructor() {
    this.panelOpen = false;
    this.timer = 0;
    this.lastPrompt = null;
    this.snapshot = null;
    this.onSpeed = null;
  }

  init() {
    this.ui = {
      prompt: el('lift-prompt'),
      promptKey: el('prompt-key'),
      promptText: el('prompt-text'),
      banner: el('ride-banner'),
      bannerLine: el('ride-line'),
      bannerSub: el('ride-sub'),
      bannerNext: el('ride-next'),
      bannerBar: el('ride-bar-fill'),
      bannerView: el('ride-view'),
      bannerDock: el('ride-dock'),
      bannerSpeed: el('ride-speed'),
      panel: el('network-panel'),
      panelLines: el('network-lines'),
      panelStats: el('network-stats'),
      panelToggle: el('network-toggle'),
      hint: el('network-hint'),
      location: el('lift-location'),
    };
    if (this.ui.panelToggle) {
      this.ui.panelToggle.addEventListener('click', () => this.toggle());
    }
    if (this.ui.bannerSpeed) {
      this.ui.bannerSpeed.addEventListener('click', (event) => {
        event.stopPropagation();
        if (this.onSpeed) this.onSpeed();
      });
    }
    this.setPanel(false);
  }

  hide() {
    this.setPanel(false);
    if (!this.ui) return;
    this.ui.prompt.classList.remove('show');
    this.ui.banner.classList.remove('show');
  }

  toggle(force) {
    this.setPanel(force === undefined ? !this.panelOpen : force);
  }

  setPanel(open) {
    this.panelOpen = open;
    if (!this.ui) return;
    this.ui.panel.classList.toggle('open', open);
    if (this.ui.hint) this.ui.hint.classList.toggle('active', open);
  }

  update(snapshot) {
    this.snapshot = snapshot;
    const u = this.ui;
    if (!u.prompt) return;

    const prompt = snapshot.prompt;
    const action = snapshot.action;
    if (prompt) {
      if (u.promptText.textContent !== prompt) u.promptText.textContent = prompt;
      const label = action && action.startsWith('E') ? 'E' : (action || 'E');
      if (u.promptKey.textContent !== label) u.promptKey.textContent = label;
      u.prompt.classList.add('show');
    } else {
      u.prompt.classList.remove('show');
    }

    if (u.location) {
      const nearest = snapshot.nearest;
      const text = nearest
        ? `Nearest lift · ${nearest.name} — ${nearest.distance} m`
        : snapshot.location || '';
      if (u.location.textContent !== text) u.location.textContent = text;
    }

    const ride = snapshot.ride;
    if (ride) {
      const chair = ride.line.type === 'chair';
      u.banner.classList.add('show');
      u.banner.style.setProperty('--line-color', ride.line.colorCss);
      u.bannerLine.textContent = ride.line.name;
      u.bannerSub.textContent = ride.line.subtitle;
      u.bannerNext.textContent = ride.docked
        ? (chair ? 'Safety bar up' : 'Doors open')
        : `Next: ${ride.nextStation}`;
      u.bannerBar.style.width = `${Math.round(ride.progress * 100)}%`;
      u.bannerView.textContent = chair
        ? 'Drag to look around'
        : `V · ${ride.view === 'inside' ? 'Inside' : 'Outside'} view`;
      u.bannerDock.textContent = ride.docked ? 'E · Get off' : '';
      u.bannerDock.classList.toggle('active', ride.docked);
      if (u.bannerSpeed) {
        const fast = snapshot.speedScale > 1;
        u.bannerSpeed.classList.toggle('active', fast);
        u.bannerSpeed.setAttribute('aria-pressed', fast ? 'true' : 'false');
        u.bannerSpeed.title = fast
          ? 'Lift speed 2× — click for the normal timetable'
          : 'Double the lift speed';
      }
    } else {
      u.banner.classList.remove('show');
    }

    this.timer -= 1;
    if (this.timer > 0) return;
    this.timer = 6;
    this._renderPanel(snapshot);
  }

  _renderPanel(snapshot) {
    const u = this.ui;
    if (!u.panelLines) return;
    const rows = snapshot.lines
      .map(({ line, active, cabins, queue }) => {
        const chair = line.type === 'chair';
        const ends = line.stations.map(formatEnd).join(chair ? ' → ' : ' ↔ ');
        const type = chair
          ? 'Chairlift · safety bar'
          : line.type === 'tram'
            ? `${line.seats} riders · shuttle`
            : `${line.seats}-seat · continuous`;
        return `
        <li class="lift-line${active ? ' active' : ''}">
          <span class="dot" style="background:${line.colorCss}"></span>
          <div class="info">
            <div class="n">${line.name}<span>${line.short}</span></div>
            <div class="r">${ends}</div>
          </div>
          <div class="meta">
            <div>${type}</div>
            <div class="q${queue ? '' : ' quiet'}">${queue} queued</div>
          </div>
        </li>`;
      })
      .join('');
    u.panelLines.innerHTML = rows;
    if (u.panelStats) {
      u.panelStats.innerHTML = `
        <span>${snapshot.stats.rides} rides taken</span>
        <span>${snapshot.stats.boarded} riders boarded</span>`;
    }
  }
}

function formatEnd(id) {
  const platform = PLATFORMS[id];
  return platform ? platform.name : id;
}
