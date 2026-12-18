// The HUD: everything the player reads about the weather, and the one control
// that lets them drive it.
//
// The layout is fixed: lift status on the left, conditions on the right, and a
// storm warning in the middle when the mountain closes anything. The banner is
// the item's requirement — a lift that stops has to say why, on screen, not
// only in a console.

import { icon } from './icons.js';

const fmtVisibility = (metres) => {
  if (!Number.isFinite(metres)) return 'unlimited';
  if (metres < 1000) return `${Math.round(metres)} m`;
  return `${(metres / 1000).toFixed(metres < 10000 ? 1 : 0)} km`;
};

const fmtTemp = (value) => `${value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)} °C`;

const STATE_LABEL = { open: 'Open', hold: 'On hold', closed: 'Closed' };
const STATE_CLASS = { open: 'ok', hold: 'warn', closed: 'bad' };

/// A one-line character note under the temperature.
function conditionNote(w) {
  if (w.id === 'blizzard') return 'whiteout · lifts closing';
  if (w.id === 'storm') return 'storm hold · low visibility';
  if (w.id === 'valleyFog') return 'cloud sea in the valley';
  if (w.id === 'overcast') return 'flat light, soft snow';
  if (w.precipitation > 0.3) return 'snow falling steadily';
  if (w.cloudCover < 0.18) return 'crisp, clear and cold';
  if (w.cloudCover < 0.5) return 'broken cloud, good light';
  return 'cloud thickening';
}

export class Hud {
  constructor({ lifts, onRegime }) {
    this.root = document.getElementById('hud');
    this.onRegime = onRegime;
    this.conditionId = null;
    this.alertKey = null;
    this.activeRegime = null;
    this.acc = 0;
    this.lastToastAt = -10;
    this.toastQueue = [];

    this.root.innerHTML = `
      <div class="vignette"></div>
      <div class="topbar">
        <section class="card lifts">
          <div class="card-head">
            <span class="eyebrow">Lift status</span>
            <span class="counter" id="lift-count">—</span>
          </div>
          <ul class="lift-list" id="lift-list"></ul>
          <p class="lift-note" id="lift-note"></p>
        </section>

        <div class="alert-slot">
          <div class="alert-host" id="alert-host" aria-live="polite"></div>
          <div class="toasts" id="toasts" aria-live="polite"></div>
        </div>

        <section class="card weather">
          <div class="card-head">
            <span class="eyebrow">Weather</span>
            <span class="live"><i></i>live</span>
          </div>
          <div class="condition">
            <div class="condition-icon" id="condition-icon"></div>
            <div class="condition-body">
              <div class="condition-name" id="condition-name">—</div>
              <div class="condition-temp" id="condition-temp">—</div>
              <div class="condition-note" id="condition-note">—</div>
            </div>
          </div>
          <dl class="readouts">
            <div><dt>Wind</dt><dd id="read-wind">—</dd></div>
            <div><dt>Gusts</dt><dd id="read-gust">—</dd></div>
            <div><dt>Visibility</dt><dd id="read-visibility">—</dd></div>
            <div><dt>Cloud cover</dt><dd id="read-cloud">—</dd></div>
            <div><dt>Snowfall</dt><dd id="read-snowfall">—</dd></div>
          </dl>
          <div class="snowpack">
            <div class="snowpack-head">
              <span>Snow surface</span>
              <strong id="read-surface">—</strong>
            </div>
            <div class="meter"><span id="snow-meter"></span></div>
            <div class="snowpack-foot">
              <span id="read-fresh">—</span>
              <span id="read-base">—</span>
            </div>
          </div>
        </section>
      </div>

      <div class="mark">Ski World <em>alpine weather</em></div>

      <div class="controls">
        <div class="regimes" id="regimes">
          <button type="button" data-regime="sunny">${icon('sun', 14)}<span>Sunshine</span></button>
          <button type="button" data-regime="overcast">${icon('cloud', 14)}<span>Cloud</span></button>
          <button type="button" data-regime="storm">${icon('storm', 14)}<span>Storm</span></button>
          <button type="button" data-regime="valleyFog">${icon('fog', 14)}<span>Fog</span></button>
        </div>
        <span class="hint">WASD fly · drag to look · 1–4 weather · H hide HUD</span>
      </div>
    `;

    this.refs = {};
    for (const element of this.root.querySelectorAll('[id]')) this.refs[element.id] = element;

    this.liftRows = new Map();
    for (const lift of lifts) {
      const row = document.createElement('li');
      row.className = 'lift';
      row.innerHTML = `
        <span class="lift-name">${lift.name}</span>
        <span class="lift-type">${lift.type}</span>
        <span class="pill">—</span>
      `;
      this.refs['lift-list'].appendChild(row);
      this.liftRows.set(lift.id, { row, pill: row.querySelector('.pill') });
    }

    for (const button of this.root.querySelectorAll('#regimes button')) {
      button.addEventListener('click', () => {
        this.onRegime?.(button.dataset.regime);
        button.blur();
      });
    }
  }

  update(dt, weather, liftSummary, snow) {
    this.acc += dt;
    if (this.acc < 0.1) return;
    this.acc = 0;

    const w = weather.snapshot();
    const refs = this.refs;

    if (w.id !== this.conditionId) {
      this.conditionId = w.id;
      refs['condition-icon'].innerHTML = icon(w.icon, 34);
      refs['condition-name'].textContent = w.name;
      refs['condition-note'].textContent = conditionNote(w);
    }
    refs['condition-temp'].textContent = fmtTemp(w.temperature);

    refs['read-wind'].textContent = `${w.windCompass} ${Math.round(w.windSpeed)} m/s`;
    refs['read-gust'].textContent = `${Math.round(w.windGust)} m/s`;
    const valleySuffix = w.fogBank > 0.4 ? ' valley' : '';
    refs['read-visibility'].textContent = `${fmtVisibility(w.visibility)}${valleySuffix}`;
    refs['read-cloud'].textContent = `${Math.round(w.cloudCover * 100)} %`;
    // Below a tenth of a centimetre an hour there is snow in the air but no
    // accumulation worth reporting; rounding that to "0.0 cm/h" read as a bug.
    refs['read-snowfall'].textContent =
      w.snowRate < 0.1
        ? w.snowRate < 0.02 ? 'None' : 'Trace'
        : `${w.snowRate.toFixed(1)} cm/h · ${
            w.snowRate < 0.4 ? 'light' : w.snowRate < 1.2 ? 'moderate' : 'heavy'
          }`;

    refs['read-surface'].textContent = snow.surface;
    refs['read-fresh'].textContent = `${Math.round(snow.newSnowCm)} cm new / 24 h`;
    refs['read-base'].textContent = `${Math.round(snow.baseCm)} cm base`;
    refs['snow-meter'].style.width = `${Math.min(100, (snow.freshCm / 40) * 100).toFixed(0)}%`;

    this._updateLifts(liftSummary);
    this._updateAlert(liftSummary, w);
    this._updateRegimeChips(weather.current);
  }

  _updateLifts(summary) {
    for (const lift of summary.lifts) {
      const row = this.liftRows.get(lift.id);
      if (!row) continue;
      row.pill.textContent = STATE_LABEL[lift.state];
      row.pill.className = `pill ${STATE_CLASS[lift.state]}`;
      row.row.classList.toggle('is-closed', lift.state === 'closed');
    }
    this.refs['lift-count'].textContent = `${summary.open} of ${summary.total} open`;
    const worst = summary.worst;
    this.refs['lift-note'].textContent = worst && worst.reason ? worst.reason : '';
    this.refs['lift-note'].classList.toggle('visible', Boolean(worst && worst.reason));
  }

  _updateAlert(summary, w) {
    let alert = null;
    if (summary.closed > 0) {
      const names = summary.lifts
        .filter((lift) => lift.state === 'closed')
        .map((lift) => lift.name)
        .join(', ');
      // "Waiting to restart" is a different story from "stopped by the wind":
      // the storm has passed, and the lines are counting down their restart
      // delay rather than being held down by the gusts.
      const restarting = summary.worst.reason.startsWith('Conditions improving');
      alert = {
        severity: 'closed',
        title:
          summary.closed === summary.total
            ? restarting
              ? 'Resort closed — reopening shortly'
              : 'Resort closed — storm hold'
            : `${summary.closed} of ${summary.total} lifts closed`,
        detail: restarting
          ? `${names} ${summary.closed === 1 ? 'is' : 'are'} waiting out the restart delay; the lines turn again once the wind has held below their limits.`
          : `${summary.worst.reason}. ${names} ${summary.closed === 1 ? 'is' : 'are'} closed until conditions ease.`,
      };
    } else if (summary.held > 0) {
      alert = {
        severity: 'held',
        title: summary.held === 1 ? 'Lift on hold' : `${summary.held} lifts on hold`,
        detail: `${summary.worst.reason}. Full speed returns as the wind drops.`,
      };
    } else if (w.fogBank > 0.45) {
      alert = {
        severity: 'info',
        title: 'Fog bank in the valley',
        detail: `Visibility ${fmtVisibility(w.visibility)} at valley level. Upper lifts are clear above it.`,
      };
    }

    // The key leaves the detail out on purpose: it carries gust speeds that
    // change every few seconds, and rebuilding the banner for each one would
    // restart its entrance animation and leave it faded out mid-slide.
    const key = alert ? `${alert.severity}|${alert.title}` : '';
    const slot = this.refs['alert-host'];

    if (key !== this.alertKey) {
      this.alertKey = key;
      if (!alert) {
        slot.innerHTML = '';
        return;
      }
      slot.innerHTML = `
        <div class="alert ${alert.severity}">
          <span class="alert-icon">${icon('warning', 18)}</span>
          <div class="alert-text">
            <strong>${alert.title}</strong>
            <span>${alert.detail}</span>
          </div>
        </div>
      `;
      return;
    }

    // Same alert, new numbers: update the sentence in place.
    if (alert) {
      const detail = slot.querySelector('.alert-text span');
      if (detail && detail.textContent !== alert.detail) detail.textContent = alert.detail;
    }
  }

  _updateRegimeChips(current) {
    if (current === this.activeRegime) return;
    this.activeRegime = current;
    for (const button of this.root.querySelectorAll('#regimes button')) {
      const active = button.dataset.regime === current;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  announceWeather(snapshot) {
    if (!snapshot?.announce) return;
    this.toast(`${icon(snapshot.icon, 16)}<span>${snapshot.announce}</span>`, 'weather');
  }

  announceLift(change) {
    if (!change) return;
    // The reason already reads like a sentence ("Gusts 20 m/s — running slow"),
    // so it follows a separator rather than being spliced into another dash.
    const text =
      change.to === 'open'
        ? `${change.name} reopened`
        : `${change.name} ${change.to === 'hold' ? 'on hold' : 'closed'}${change.reason ? ` · ${change.reason.toLowerCase()}` : ''}`;
    this.toast(`${icon(change.to === 'open' ? 'lift' : 'warning', 16)}<span>${text}</span>`, change.to);
  }

  toast(html, kind) {
    const now = performance.now() / 1000;
    // Weather fronts and lift changes can land together; keep the stack short
    // and let the latest win rather than piling up five banners.
    if (now - this.lastToastAt < 2.2 || this.toastQueue.length > 2) return;
    this.lastToastAt = now;

    const element = document.createElement('div');
    element.className = `toast ${kind}`;
    element.innerHTML = html;
    this.refs.toasts.appendChild(element);
    this.toastQueue.push(element);
    window.setTimeout(() => {
      element.classList.add('out');
      window.setTimeout(() => {
        element.remove();
        const index = this.toastQueue.indexOf(element);
        if (index >= 0) this.toastQueue.splice(index, 1);
      }, 450);
    }, 5200);
  }

  toggle() {
    this.root.classList.toggle('hidden');
  }
}
