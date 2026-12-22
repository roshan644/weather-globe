import { icons } from './icons.js';
import { formatCoords, formatTimeHHMM, getLocalHour } from '../earth/geoUtils.js';
import { windDegToCompass } from '../data/regions.js';

function buildModeButtonsHtml() {
  return `
    <div class="mode-grid">
      <button class="mode-btn" data-mode="clear" type="button">${icons.sun}<span>Clear</span></button>
      <button class="mode-btn" data-mode="rain" type="button">${icons.rain}<span>Rain</span></button>
      <button class="mode-btn" data-mode="thunderstorm" type="button">${icons.storm}<span>Storm</span></button>
      <button class="mode-btn" data-mode="snow" type="button">${icons.snow}<span>Snow</span></button>
      <button class="mode-btn" data-mode="wind" type="button">${icons.wind}<span>Wind</span></button>
    </div>
  `;
}

function buildLayerButtonsHtml(extraClass = '') {
  return `
    <div class="layer-grid ${extraClass}">
      <button class="layer-chip active" data-layer="wind" type="button"><span>Wind Flow</span><span class="chip-dot"></span></button>
      <button class="layer-chip active" data-layer="rain" type="button"><span>Rain & Splash</span><span class="chip-dot"></span></button>
      <button class="layer-chip active" data-layer="snow" type="button"><span>Snow & Drift</span><span class="chip-dot"></span></button>
      <button class="layer-chip active" data-layer="cityLights" type="button"><span>City Lights</span><span class="chip-dot"></span></button>
      <button class="layer-chip active" data-layer="pins" type="button"><span>Beacons</span><span class="chip-dot"></span></button>
      <button class="layer-chip active" data-layer="borders" type="button"><span>Borders</span><span class="chip-dot"></span></button>
    </div>
  `;
}

/**
 * Builds and manages both the spacious Desktop HUD and the native-feeling
 * Mobile Phone Bottom Sheet (with swipe-to-expand, tabs, and thumb-friendly sliders).
 */
export function createHUD(root, regions, callbacks) {
  const isWide = window.innerWidth >= 1080;

  root.innerHTML = `
    <header class="top-bar">
      <div class="brand-mark hud-interactive">
        <div>
          <div class="brand-title">AETHER</div>
          <div class="brand-sub">Global Observatory</div>
        </div>
        <div class="brand-divider"></div>
        <div class="clock-readout">
          <div class="clock-utc" id="hud-utc-clock">17:34 UTC</div>
          <div class="clock-label" id="hud-local-clock">17:34 LOCAL</div>
        </div>
      </div>

      <div class="top-actions hud-interactive">
        <div class="region-picker-wrap">
          <button class="glass-btn" id="btn-region-picker" type="button" aria-haspopup="listbox" aria-expanded="false">
            ${icons.pin}
            <span id="picker-region-name">London</span>
            ${icons.chevronDown}
          </button>
          <div class="region-dropdown" id="region-dropdown" role="listbox"></div>
        </div>

        <div class="segmented" role="group" aria-label="Camera perspective">
          <button class="seg-btn active" id="btn-cam-globe" type="button" title="Orbital Globe View" aria-label="Globe view">
            ${icons.globe}
            <span>Globe</span>
          </button>
          <button class="seg-btn" id="btn-cam-focus" type="button" title="Surface Weather View" aria-label="Focus view">
            ${icons.focus}
            <span>Focus</span>
          </button>
        </div>

        <button class="glass-btn ${isWide ? 'active' : ''}" id="btn-toggle-panel" type="button" aria-label="Toggle atmosphere controls">
          ${icons.sliders}
          <span>Controls</span>
        </button>
      </div>
    </header>

    <!-- Desktop Telemetry Card -->
    <section class="telemetry-card hud-interactive" aria-label="Live atmospheric data">
      <div class="tele-header">
        <div>
          <div class="tele-location" data-bind="name">London</div>
          <div class="tele-coords" data-bind="coords">51.51° N, 0.13° W</div>
        </div>
        <div class="tele-source" data-bind="source">Model</div>
      </div>

      <div class="tele-hero">
        <div class="tele-temp" data-bind="temp">7.4<span>°C</span></div>
        <div class="tele-cond-block">
          <div class="tele-cond" data-bind="cond">Steady Rain</div>
          <div class="tele-feels" data-bind="feels">Feels 4.1°C</div>
        </div>
      </div>

      <div class="tele-grid">
        <div>
          <div class="tele-metric-label">Wind</div>
          <div class="tele-metric-val" data-bind="wind">28 km/h WSW</div>
        </div>
        <div>
          <div class="tele-metric-label">Humidity</div>
          <div class="tele-metric-val" data-bind="humidity">86%</div>
        </div>
        <div>
          <div class="tele-metric-label">Pressure</div>
          <div class="tele-metric-val" data-bind="pressure">1004 hPa</div>
        </div>
        <div>
          <div class="tele-metric-label">Precip</div>
          <div class="tele-metric-val" data-bind="precip">3.4 mm/h</div>
        </div>
        <div>
          <div class="tele-metric-label">Clouds</div>
          <div class="tele-metric-val" data-bind="clouds">84%</div>
        </div>
        <div>
          <div class="tele-metric-label">Visibility</div>
          <div class="tele-metric-val" data-bind="vis">7.2 km</div>
        </div>
      </div>

      <div class="tele-accum-wrap" data-bind="accumWrap">
        <div class="tele-accum-head">
          <span>Snow Accumulation</span>
          <span class="tele-accum-val" data-bind="accumVal">0%</span>
        </div>
        <div class="tele-accum-bar">
          <div class="tele-accum-fill" data-bind="accumFill"></div>
        </div>
      </div>
    </section>

    <!-- Desktop Controls Side Rail -->
    <aside class="controls-panel hud-interactive ${isWide ? '' : 'collapsed'}" id="controls-panel" aria-label="Atmospheric simulation controls">
      <div class="panel-section">
        <div class="section-head">
          <span class="section-title">Condition</span>
          <button class="mini-action-btn" data-action="sync-live" type="button">
            ${icons.refresh}
            <span>Live</span>
          </button>
        </div>
        ${buildModeButtonsHtml()}
      </div>

      <div class="panel-section">
        <div class="section-head">
          <span class="section-title">Phenomena</span>
          <button class="mini-action-btn" data-action="melt-snow" type="button">Clear Snow</button>
        </div>
        <div class="slider-row">
          <div class="slider-meta"><span class="slider-label">Rain Intensity</span><span class="slider-val" data-bind="valRain">78%</span></div>
          <input class="hairline-slider" data-param="rainIntensity" type="range" min="0" max="100" value="78" />
        </div>
        <div class="slider-row">
          <div class="slider-meta"><span class="slider-label">Snowfall</span><span class="slider-val" data-bind="valSnow">0%</span></div>
          <input class="hairline-slider" data-param="snowIntensity" type="range" min="0" max="100" value="0" />
        </div>
        <div class="slider-row">
          <div class="slider-meta"><span class="slider-label">Snow Accumulation</span><span class="slider-val" data-bind="valAccum">0%</span></div>
          <input class="hairline-slider" data-param="snowAccum" type="range" min="0" max="100" value="0" />
        </div>
        <div class="slider-row">
          <div class="slider-meta"><span class="slider-label">Wind Velocity</span><span class="slider-val" data-bind="valWind">28 km/h</span></div>
          <input class="hairline-slider" data-param="windSpeedKmh" type="range" min="4" max="120" value="28" />
        </div>
        <div class="slider-row">
          <div class="slider-meta"><span class="slider-label">Cloud Cover</span><span class="slider-val" data-bind="valClouds">78%</span></div>
          <input class="hairline-slider" data-param="cloudCover" type="range" min="0" max="100" value="78" />
        </div>
      </div>

      <div class="panel-section">
        <div class="section-head">
          <span class="section-title">Solar Time (UTC)</span>
          <div style="display:flex;gap:4px;">
            <button class="mini-action-btn" data-action="time-now" type="button">Now</button>
            <button class="mini-action-btn" data-action="time-play" type="button" aria-label="Toggle day-night cycle">${icons.play}</button>
          </div>
        </div>
        <div class="slider-row">
          <div class="slider-meta"><span class="slider-label" data-bind="solarPhase">Dusk Terminator</span><span class="slider-val" data-bind="valTime">17:34</span></div>
          <input class="hairline-slider" data-param="utcMinutes" type="range" min="0" max="1440" step="5" value="1054" />
        </div>
        <div class="time-ticks">
          <button class="tick-btn" data-utc="0" type="button">00:00</button>
          <button class="tick-btn" data-utc="6" type="button">06:00</button>
          <button class="tick-btn" data-utc="12" type="button">12:00</button>
          <button class="tick-btn" data-utc="18" type="button">18:00</button>
        </div>
      </div>

      <div class="panel-section">
        <div class="section-head"><span class="section-title">Layers</span></div>
        ${buildLayerButtonsHtml()}
      </div>
    </aside>

    <!-- Native Mobile Phone Draggable Bottom Sheet -->
    <section class="mobile-sheet hud-interactive" id="mobile-sheet" aria-label="Mobile weather controls">
      <div class="mobile-sheet-grab" id="ms-grab-area">
        <div class="grab-bar"></div>
      </div>

      <div class="mobile-sheet-summary" id="ms-summary-toggle">
        <div class="ms-loc">
          <div class="ms-city-row">
            <span class="ms-city" data-bind="name">London</span>
            <span class="tele-source" data-bind="source">Model</span>
          </div>
          <div class="ms-cond"><span data-bind="cond">Steady Rain</span> · <span data-bind="windShort">28 km/h</span></div>
        </div>
        <div class="ms-right">
          <div class="ms-temp" data-bind="temp">7.4<span>°C</span></div>
          <button class="ms-expand-btn" id="ms-expand-btn" type="button" aria-label="Expand details">
            ${icons.chevronDown}
          </button>
        </div>
      </div>

      <div class="ms-mode-strip">
        ${buildModeButtonsHtml()}
      </div>

      <div class="mobile-sheet-body">
        <div class="ms-tabs" role="tablist">
          <button class="ms-tab active" data-tab="data" type="button" role="tab">Live Data</button>
          <button class="ms-tab" data-tab="weather" type="button" role="tab">Atmosphere</button>
          <button class="ms-tab" data-tab="layers" type="button" role="tab">Layers</button>
        </div>

        <!-- Tab 1: Live Telemetry Data -->
        <div class="ms-tab-content active" data-tab-panel="data">
          <div class="section-head">
            <span class="tele-coords" style="margin:0;" data-bind="coords">51.51° N, 0.13° W</span>
            <button class="mini-action-btn" data-action="sync-live" type="button">
              ${icons.refresh}
              <span>Sync Live</span>
            </button>
          </div>
          <div class="ms-tele-grid">
            <div><div class="tele-metric-label">Wind</div><div class="tele-metric-val" data-bind="wind">28 km/h WSW</div></div>
            <div><div class="tele-metric-label">Humidity</div><div class="tele-metric-val" data-bind="humidity">86%</div></div>
            <div><div class="tele-metric-label">Pressure</div><div class="tele-metric-val" data-bind="pressure">1004 hPa</div></div>
            <div><div class="tele-metric-label">Precip</div><div class="tele-metric-val" data-bind="precip">3.4 mm/h</div></div>
            <div><div class="tele-metric-label">Clouds</div><div class="tele-metric-val" data-bind="clouds">84%</div></div>
            <div><div class="tele-metric-label">Visibility</div><div class="tele-metric-val" data-bind="vis">7.2 km</div></div>
          </div>
          <div class="tele-accum-wrap" style="margin-top:0;padding-top:0;border-top:none;" data-bind="accumWrap">
            <div class="tele-accum-head">
              <span>Snow Accumulation</span>
              <span class="tele-accum-val" data-bind="accumVal">0%</span>
            </div>
            <div class="tele-accum-bar">
              <div class="tele-accum-fill" data-bind="accumFill"></div>
            </div>
          </div>
          <div class="ms-touch-hint">1 finger drag to orbit · Pinch to zoom · Tap Earth to inspect</div>
        </div>

        <!-- Tab 2: Touch-Friendly Phenomena & Time Controls -->
        <div class="ms-tab-content" data-tab-panel="weather">
          <div class="section-head">
            <span class="section-title">Phenomena</span>
            <button class="mini-action-btn" data-action="melt-snow" type="button">Clear Snow</button>
          </div>
          <div class="slider-row ms-slider-row">
            <div class="slider-meta"><span class="slider-label">Rain Intensity</span><span class="slider-val" data-bind="valRain">78%</span></div>
            <input class="hairline-slider" data-param="rainIntensity" type="range" min="0" max="100" value="78" />
          </div>
          <div class="slider-row ms-slider-row">
            <div class="slider-meta"><span class="slider-label">Snowfall</span><span class="slider-val" data-bind="valSnow">0%</span></div>
            <input class="hairline-slider" data-param="snowIntensity" type="range" min="0" max="100" value="0" />
          </div>
          <div class="slider-row ms-slider-row">
            <div class="slider-meta"><span class="slider-label">Snow Accumulation</span><span class="slider-val" data-bind="valAccum">0%</span></div>
            <input class="hairline-slider" data-param="snowAccum" type="range" min="0" max="100" value="0" />
          </div>
          <div class="slider-row ms-slider-row">
            <div class="slider-meta"><span class="slider-label">Wind Velocity</span><span class="slider-val" data-bind="valWind">28 km/h</span></div>
            <input class="hairline-slider" data-param="windSpeedKmh" type="range" min="4" max="120" value="28" />
          </div>
          <div class="slider-row ms-slider-row">
            <div class="slider-meta"><span class="slider-label">Cloud Cover</span><span class="slider-val" data-bind="valClouds">78%</span></div>
            <input class="hairline-slider" data-param="cloudCover" type="range" min="0" max="100" value="78" />
          </div>

          <div class="panel-section" style="padding-top:12px;border-top:1px solid var(--glass-border);">
            <div class="section-head">
              <span class="section-title">Solar Time (UTC)</span>
              <div style="display:flex;gap:6px;">
                <button class="mini-action-btn" data-action="time-now" type="button">Now</button>
                <button class="mini-action-btn" data-action="time-play" type="button" aria-label="Toggle day-night cycle">${icons.play}</button>
              </div>
            </div>
            <div class="slider-row ms-slider-row">
              <div class="slider-meta"><span class="slider-label" data-bind="solarPhase">Dusk Terminator</span><span class="slider-val" data-bind="valTime">17:34</span></div>
              <input class="hairline-slider" data-param="utcMinutes" type="range" min="0" max="1440" step="5" value="1054" />
            </div>
            <div class="time-ticks">
              <button class="tick-btn" data-utc="0" type="button">00:00</button>
              <button class="tick-btn" data-utc="6" type="button">06:00</button>
              <button class="tick-btn" data-utc="12" type="button">12:00</button>
              <button class="tick-btn" data-utc="18" type="button">18:00</button>
            </div>
          </div>
        </div>

        <!-- Tab 3: Layers -->
        <div class="ms-tab-content" data-tab-panel="layers">
          ${buildLayerButtonsHtml('ms-layer-grid')}
          <div class="ms-touch-hint" style="padding-top:6px;">Tip: Switch to Focus view (crosshair icon) for close-up rain splashes &amp; snow drifts.</div>
        </div>
      </div>
    </section>

    <div class="hint-pill" id="hint-pill">Drag to orbit · Scroll to zoom · Click anywhere on Earth</div>
  `;

  // Populate region dropdown
  const dropdown = root.querySelector('#region-dropdown');
  const regionBtns = new Map();
  for (const r of regions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'region-item';
    btn.innerHTML = `
      <div>
        <div class="region-item-name">${r.name}</div>
        <div class="region-item-sub">${r.country} · ${r.climate}</div>
      </div>
      <div class="region-item-right">
        <div class="region-item-temp">${r.baseline.tempC.toFixed(0)}°C</div>
        <div class="region-item-cond">${r.baseline.condition}</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      dropdown.classList.remove('open');
      pickerBtn.setAttribute('aria-expanded', 'false');
      callbacks.onSelectRegion(r);
    });
    dropdown.appendChild(btn);
    regionBtns.set(r.id, btn);
  }

  // Element refs
  const pickerBtn = root.querySelector('#btn-region-picker');
  const pickerName = root.querySelector('#picker-region-name');
  const panel = root.querySelector('#controls-panel');
  const togglePanelBtn = root.querySelector('#btn-toggle-panel');
  const btnGlobe = root.querySelector('#btn-cam-globe');
  const btnFocus = root.querySelector('#btn-cam-focus');
  const hintPill = root.querySelector('#hint-pill');
  const hudUtc = root.querySelector('#hud-utc-clock');
  const hudLocal = root.querySelector('#hud-local-clock');
  const mobileSheet = root.querySelector('#mobile-sheet');
  const msGrab = root.querySelector('#ms-grab-area');
  const msSummary = root.querySelector('#ms-summary-toggle');
  const msExpandBtn = root.querySelector('#ms-expand-btn');

  const syncSheetAria = () => {
    const exp = mobileSheet.classList.contains('expanded');
    msExpandBtn.setAttribute('aria-label', exp ? 'Collapse details' : 'Expand details');
    msExpandBtn.setAttribute('aria-expanded', String(exp));
  };

  // Wire Region Picker
  pickerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = dropdown.classList.toggle('open');
    pickerBtn.setAttribute('aria-expanded', String(isOpen));
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.region-picker-wrap') && !e.target.closest('#region-dropdown')) {
      dropdown.classList.remove('open');
      pickerBtn.setAttribute('aria-expanded', 'false');
    }
  });

  // Wire Desktop Panel Toggle
  togglePanelBtn.addEventListener('click', () => {
    const isCollapsed = panel.classList.toggle('collapsed');
    togglePanelBtn.classList.toggle('active', !isCollapsed);
  });

  // Wire Camera Switch
  btnGlobe.addEventListener('click', () => callbacks.onSetCameraMode('globe'));
  btnFocus.addEventListener('click', () => callbacks.onSetCameraMode('focus'));

  // Wire Shared Actions (works identically on Desktop & Mobile sheet)
  root.querySelectorAll('[data-action="sync-live"]').forEach((el) =>
    el.addEventListener('click', () => callbacks.onSyncLive())
  );
  root.querySelectorAll('[data-action="melt-snow"]').forEach((el) =>
    el.addEventListener('click', () => callbacks.onClearSnow())
  );
  root.querySelectorAll('[data-action="time-now"]').forEach((el) =>
    el.addEventListener('click', () => callbacks.onResetTimeNow())
  );
  root.querySelectorAll('[data-action="time-play"]').forEach((el) =>
    el.addEventListener('click', () => callbacks.onToggleTimePlay())
  );

  // Wire Condition Modes (Desktop + Mobile)
  root.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onSelectMode(btn.dataset.mode));
  });

  // Wire Time Ticks (Desktop + Mobile)
  root.querySelectorAll('.tick-btn').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onSetUtcHour(Number(btn.dataset.utc)));
  });

  // Wire Layers (Desktop + Mobile)
  root.querySelectorAll('.layer-chip').forEach((chip) => {
    chip.addEventListener('click', () => callbacks.onToggleLayer(chip.dataset.layer));
  });

  // Wire Sliders (Desktop + Mobile synced seamlessly)
  root.querySelectorAll('[data-param]').forEach((input) => {
    input.addEventListener('input', () => {
      const p = input.dataset.param;
      const v = Number(input.value);
      if (p === 'utcMinutes') {
        callbacks.onSetUtcHour(v / 60);
      } else if (p === 'windSpeedKmh') {
        callbacks.onParamChange(p, v);
      } else {
        callbacks.onParamChange(p, v / 100);
      }
    });
  });

  // Wire Mobile Bottom Sheet Tabs
  root.querySelectorAll('.ms-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      root.querySelectorAll('.ms-tab').forEach((t) => t.classList.toggle('active', t === tab));
      root.querySelectorAll('.ms-tab-content').forEach((c) => {
        c.classList.toggle('active', c.dataset.tabPanel === target);
      });
    });
  });

  // Wire Mobile Bottom Sheet Tap & Swipe Gesture
  let sheetStartY = null;
  let draggedSheet = false;

  const onSheetStart = (clientY) => {
    sheetStartY = clientY;
    draggedSheet = false;
  };
  const onSheetMove = (clientY) => {
    if (sheetStartY === null) return;
    const dy = clientY - sheetStartY;
    if (Math.abs(dy) > 22) {
      draggedSheet = true;
      if (dy < -24) mobileSheet.classList.add('expanded');
      if (dy > 24) mobileSheet.classList.remove('expanded');
      syncSheetAria();
      sheetStartY = null;
    }
  };
  const onSheetEnd = () => {
    sheetStartY = null;
  };

  [msGrab, msSummary].forEach((el) => {
    el.addEventListener('pointerdown', (e) => onSheetStart(e.clientY));
    el.addEventListener('pointermove', (e) => onSheetMove(e.clientY));
    el.addEventListener('pointerup', onSheetEnd);
    el.addEventListener('pointercancel', onSheetEnd);
  });

  msSummary.addEventListener('click', () => {
    if (draggedSheet) {
      draggedSheet = false;
      return;
    }
    mobileSheet.classList.toggle('expanded');
    syncSheetAria();
  });

  // Helper to update all bound DOM nodes cleanly across Desktop & Mobile simultaneously
  const bindAll = (key, fn) => {
    root.querySelectorAll(`[data-bind="${key}"]`).forEach(fn);
  };

  function update(state, solarElevCos) {
    pickerName.textContent = state.regionName;

    for (const [id, btn] of regionBtns.entries()) {
      btn.classList.toggle('active', id === state.regionId);
    }

    btnGlobe.classList.toggle('active', state.cameraMode === 'globe');
    btnFocus.classList.toggle('active', state.cameraMode === 'focus');

    const coordsStr = formatCoords(state.lat, state.lon);
    const sourceText = state.isLive ? 'Live' : state.source === 'Atmospheric Model' ? 'Model' : state.source || 'Model';
    const windStr = `${Math.round(state.windSpeedKmh)} km/h ${windDegToCompass(state.windDirDeg)}`;
    const activePrecip = Math.max(
      state.precipMm,
      state.rainIntensity > 0.05 ? state.rainIntensity * 12.5 : state.snowIntensity * 4.2
    );

    bindAll('name', (el) => (el.textContent = state.regionName));
    bindAll('coords', (el) => (el.textContent = coordsStr));
    bindAll('source', (el) => {
      el.textContent = sourceText;
      el.classList.toggle('live', Boolean(state.isLive));
    });
    bindAll('temp', (el) => (el.innerHTML = `${Number(state.tempC).toFixed(1)}<span>°C</span>`));
    bindAll('cond', (el) => (el.textContent = state.conditionLabel));
    bindAll('feels', (el) => (el.textContent = `Feels ${Number(state.feelsLikeC).toFixed(1)}°C`));
    bindAll('wind', (el) => (el.textContent = windStr));
    bindAll('windShort', (el) => (el.textContent = `${Math.round(state.windSpeedKmh)} km/h`));
    bindAll('humidity', (el) => (el.textContent = `${Math.round(state.humidity)}%`));
    bindAll('pressure', (el) => (el.textContent = `${Math.round(state.pressureHpa)} hPa`));
    bindAll('precip', (el) => (el.textContent = `${activePrecip.toFixed(1)} mm/h`));
    bindAll('clouds', (el) => (el.textContent = `${Math.round(state.cloudCover * 100)}%`));
    bindAll('vis', (el) => (el.textContent = `${Number(state.visibilityKm).toFixed(1)} km`));

    // Snow accumulation bar
    const showSnowBar = state.snowAccum > 0.02 || state.snowIntensity > 0.05;
    const accumPct = Math.round(state.snowAccum * 100);
    bindAll('accumWrap', (el) => el.classList.toggle('visible', showSnowBar));
    bindAll('accumVal', (el) => (el.textContent = `${accumPct}%`));
    bindAll('accumFill', (el) => (el.style.width = `${accumPct}%`));

    // Mode buttons
    root.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.condition);
    });

    // Sliders
    const rainPct = Math.round(state.rainIntensity * 100);
    const snowPct = Math.round(state.snowIntensity * 100);
    const cloudPct = Math.round(state.cloudCover * 100);
    const windVal = Math.round(state.windSpeedKmh);
    const utcMins = Math.round(state.utcHours * 60) % 1440;

    root.querySelectorAll('[data-param="rainIntensity"]').forEach((i) => (i.value = String(rainPct)));
    root.querySelectorAll('[data-param="snowIntensity"]').forEach((i) => (i.value = String(snowPct)));
    root.querySelectorAll('[data-param="snowAccum"]').forEach((i) => (i.value = String(accumPct)));
    root.querySelectorAll('[data-param="windSpeedKmh"]').forEach((i) => (i.value = String(windVal)));
    root.querySelectorAll('[data-param="cloudCover"]').forEach((i) => (i.value = String(cloudPct)));
    root.querySelectorAll('[data-param="utcMinutes"]').forEach((i) => (i.value = String(utcMins)));

    bindAll('valRain', (el) => (el.textContent = `${rainPct}%`));
    bindAll('valSnow', (el) => (el.textContent = `${snowPct}%`));
    bindAll('valAccum', (el) => (el.textContent = `${accumPct}%`));
    bindAll('valWind', (el) => (el.textContent = `${windVal} km/h`));
    bindAll('valClouds', (el) => (el.textContent = `${cloudPct}%`));

    const utcStr = formatTimeHHMM(state.utcHours);
    const localStr = formatTimeHHMM(getLocalHour(state.utcHours, state.lon));
    hudUtc.textContent = `${utcStr} UTC`;
    hudLocal.textContent = `${localStr} LOCAL`;
    bindAll('valTime', (el) => (el.textContent = utcStr));

    const phaseText =
      solarElevCos > 0.35
        ? 'Direct Daylight'
        : solarElevCos > 0.04
          ? 'Low Golden Sun'
          : solarElevCos > -0.14
            ? 'Twilight Terminator'
            : 'Local Night';
    bindAll('solarPhase', (el) => (el.textContent = phaseText));

    root.querySelectorAll('[data-action="time-play"]').forEach((btn) => {
      btn.classList.toggle('active', state.playTime);
      btn.innerHTML = state.playTime ? icons.pause : icons.play;
    });

    root.querySelectorAll('.layer-chip').forEach((chip) => {
      chip.classList.toggle('active', Boolean(state.layers[chip.dataset.layer]));
    });
  }

  return {
    update,
    fadeHint() {
      hintPill.classList.add('faded');
    },
    setSheetExpanded(expanded) {
      mobileSheet.classList.toggle('expanded', expanded);
      syncSheetAria();
    },
  };
}
