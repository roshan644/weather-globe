import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import {
  GLOBE_RADIUS,
  latLonToVector3,
  vector3ToLatLon,
  getSunDirection,
  getLocalSolarElevation,
  getLocalBasis,
} from './earth/geoUtils.js';
import { createGlobeAssembly } from './earth/globe.js';
import { createSkyDome } from './earth/skyDome.js';
import { createRainSystem } from './weather/rainSystem.js';
import { createSnowSystem } from './weather/snowSystem.js';
import { createWindSystem } from './weather/windSystem.js';
import { REGIONS, WEATHER_MODES, estimateClimatology } from './data/regions.js';
import { fetchLiveWeather } from './data/weatherApi.js';
import { createHUD } from './ui/hud.js';

// ---------- Initial State ----------
const nowDate = new Date();
const initialUtcHours = nowDate.getUTCHours() + nowDate.getUTCMinutes() / 60;
const defaultRegion = REGIONS[0]; // London (North Atlantic Maritime — rain & wind at Dec twilight)

const state = {
  regionId: defaultRegion.id,
  regionName: defaultRegion.name,
  lat: defaultRegion.lat,
  lon: defaultRegion.lon,
  tempC: defaultRegion.baseline.tempC,
  feelsLikeC: defaultRegion.baseline.feelsLikeC,
  humidity: defaultRegion.baseline.humidity,
  pressureHpa: defaultRegion.baseline.pressureHpa,
  windSpeedKmh: defaultRegion.baseline.windSpeedKmh,
  windDirDeg: defaultRegion.baseline.windDirDeg,
  cloudCover: defaultRegion.baseline.cloudCover / 100,
  precipMm: defaultRegion.baseline.precipMm,
  visibilityKm: defaultRegion.baseline.visibilityKm,
  condition: defaultRegion.baseline.condition,
  conditionLabel: defaultRegion.baseline.conditionLabel,
  source: 'Atmospheric Model',
  isLive: false,
  rainIntensity: 0.78,
  snowIntensity: 0.0,
  snowAccum: 0.0,
  rainWetness: 0.85,
  stormStrength: 0.78,
  utcHours: initialUtcHours,
  playTime: false,
  cameraMode: 'globe',
  layers: {
    wind: true,
    rain: true,
    snow: true,
    cityLights: true,
    pins: true,
    borders: true,
  },
};

// ---------- Renderer, Scene, Camera ----------
const canvas = document.querySelector('#scene-canvas');
const isCompactMobile = () => window.innerWidth <= 768;
const getIdealPixelRatio = () => Math.min(window.devicePixelRatio || 1, isCompactMobile() ? 1.75 : 2.0);
const getGlobeDistance = () => {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  if (aspect >= 1.0) return 5.45;
  // Pull back smoothly on portrait phone screens so full globe + outer atmosphere halo fits cleanly
  return Math.min(12.2, 5.45 / Math.max(0.42, aspect * 0.82));
};
const getGlobeTargetYOffset = () => {
  // On mobile portrait, shift target slightly down so Earth rests centered above the bottom sheet
  return isCompactMobile() ? -0.58 : 0.0;
};

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(getIdealPixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x03060c);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.04, 140);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.minDistance = 2.26;
controls.maxDistance = 14.5;
controls.rotateSpeed = isCompactMobile() ? 0.62 : 0.52;
controls.zoomSpeed = 0.8;
controls.touches = {
  ONE: THREE.TOUCH.ROTATE,
  TWO: THREE.TOUCH.DOLLY_ROTATE,
};

// ---------- Build Globe + Weather Particle Systems ----------
const globe = createGlobeAssembly(scene, REGIONS);
const skyDome = createSkyDome(scene);
const rainSystem = createRainSystem(scene);
const snowSystem = createSnowSystem(scene);
const windSystem = createWindSystem(scene);

// Place initial beacon & camera facing London from responsive orbital distance
globe.setFocusBeacon(state.lat, state.lon);
const initDist = getGlobeDistance();
const initPos = latLonToVector3(state.lat - 4, state.lon + 8, initDist);
camera.position.set(initPos.x, initPos.y, initPos.z);
controls.target.set(0, getGlobeTargetYOffset(), 0);
controls.update();

// Smooth camera fly-to controller
let cameraAnim = null;
function flyToRegion(lat, lon, mode = state.cameraMode, duration = 1.15) {
  state.cameraMode = mode;
  const startPos = camera.position.clone();
  const startTarget = controls.target.clone();

  let endPos;
  let endTarget = new THREE.Vector3(0, getGlobeTargetYOffset(), 0);

  if (mode === 'focus') {
    // Low oblique horizon angle looking across the region's weather column & curved Earth limb
    const basis = getLocalBasis(lat, lon);
    const up = new THREE.Vector3(basis.up.x, basis.up.y, basis.up.z);
    const east = new THREE.Vector3(basis.east.x, basis.east.y, basis.east.z);
    const north = new THREE.Vector3(basis.north.x, basis.north.y, basis.north.z);
    const surfacePt = up.clone().multiplyScalar(GLOBE_RADIUS * 1.006);
    endTarget = surfacePt.clone().addScaledVector(up, isCompactMobile() ? 0.02 : 0.055);
    const backScale = isCompactMobile() ? 0.62 : 0.44;
    const upScale = isCompactMobile() ? 0.34 : 0.24;
    endPos = surfacePt
      .clone()
      .addScaledVector(up, upScale)
      .addScaledVector(north, -backScale)
      .addScaledVector(east, 0.24);
    controls.minDistance = 0.22;
    controls.maxDistance = 14.5;
  } else {
    const p = latLonToVector3(lat, lon, getGlobeDistance());
    endPos = new THREE.Vector3(p.x, p.y, p.z);
    controls.minDistance = 2.26;
    controls.maxDistance = 14.5;
  }

  cameraAnim = {
    startTime: performance.now(),
    durationMs: duration * 1000,
    startPos,
    endPos,
    startTarget,
    endTarget,
    sphericalOrbit: mode === 'globe',
  };
}

// Cancel fly-to immediately if user manually grabs/zooms
let userInteracted = false;
controls.addEventListener('start', () => {
  cameraAnim = null;
  if (!userInteracted) {
    userInteracted = true;
    hud.fadeHint();
  }
});

// ---------- Dynamic Lighting & Atmospheric Color Presets ----------
const weatherPalettes = {
  clear: {
    sun: new THREE.Color(1.0, 0.98, 0.93),
    ambient: new THREE.Color(0.24, 0.34, 0.50),
    tint: new THREE.Color(1.0, 1.0, 1.0),
    cloudTint: new THREE.Color(1.0, 1.0, 1.0),
    atmoDay: new THREE.Color(0.30, 0.66, 1.0),
    atmoIntensity: 0.94,
  },
  rain: {
    sun: new THREE.Color(0.86, 0.91, 0.98),
    ambient: new THREE.Color(0.18, 0.26, 0.38),
    tint: new THREE.Color(0.88, 0.94, 1.02),
    cloudTint: new THREE.Color(0.82, 0.88, 0.95),
    atmoDay: new THREE.Color(0.28, 0.56, 0.86),
    atmoIntensity: 0.82,
  },
  thunderstorm: {
    sun: new THREE.Color(0.76, 0.84, 0.96),
    ambient: new THREE.Color(0.14, 0.20, 0.34),
    tint: new THREE.Color(0.78, 0.86, 1.0),
    cloudTint: new THREE.Color(0.68, 0.75, 0.86),
    atmoDay: new THREE.Color(0.22, 0.44, 0.78),
    atmoIntensity: 0.76,
  },
  snow: {
    sun: new THREE.Color(0.94, 0.97, 1.0),
    ambient: new THREE.Color(0.28, 0.36, 0.48),
    tint: new THREE.Color(0.95, 0.98, 1.04),
    cloudTint: new THREE.Color(0.94, 0.97, 1.0),
    atmoDay: new THREE.Color(0.46, 0.72, 0.98),
    atmoIntensity: 0.96,
  },
  wind: {
    sun: new THREE.Color(0.96, 0.98, 1.0),
    ambient: new THREE.Color(0.22, 0.33, 0.46),
    tint: new THREE.Color(0.93, 0.98, 1.02),
    cloudTint: new THREE.Color(0.90, 0.95, 1.0),
    atmoDay: new THREE.Color(0.26, 0.68, 0.96),
    atmoIntensity: 0.95,
  },
};

const currentPalette = {
  sun: weatherPalettes.rain.sun.clone(),
  ambient: weatherPalettes.rain.ambient.clone(),
  tint: weatherPalettes.rain.tint.clone(),
  cloudTint: weatherPalettes.rain.cloudTint.clone(),
  atmoDay: weatherPalettes.rain.atmoDay.clone(),
  atmoIntensity: 0.85,
};

function applyTelemetry(data, autoApplyMode = true) {
  state.tempC = data.tempC;
  state.feelsLikeC = data.feelsLikeC;
  state.humidity = data.humidity;
  state.pressureHpa = data.pressureHpa;
  state.windSpeedKmh = data.windSpeedKmh;
  state.windDirDeg = data.windDirDeg;
  state.cloudCover = Math.max(0.08, Math.min(1, data.cloudCover / 100));
  state.precipMm = data.precipMm;
  state.visibilityKm = data.visibilityKm;
  state.source = data.source || 'Atmospheric Model';
  state.isLive = Boolean(data.isLive);

  if (autoApplyMode) {
    state.condition = data.condition;
    state.conditionLabel = data.conditionLabel;
    if (data.condition === 'rain') {
      state.rainIntensity = Math.max(0.55, Math.min(1.0, 0.55 + data.precipMm * 0.08));
      state.snowIntensity = 0.0;
      state.rainWetness = 0.85;
      state.stormStrength = 0.8;
    } else if (data.condition === 'thunderstorm') {
      state.rainIntensity = 1.0;
      state.snowIntensity = 0.0;
      state.rainWetness = 1.0;
      state.stormStrength = 1.15;
    } else if (data.condition === 'snow') {
      state.rainIntensity = 0.0;
      state.snowIntensity = 0.85;
      state.snowAccum = Math.max(state.snowAccum, 0.52);
      state.rainWetness = 0.0;
      state.stormStrength = 0.65;
    } else if (data.condition === 'wind') {
      state.rainIntensity = 0.0;
      state.snowIntensity = 0.0;
      state.rainWetness = 0.0;
      state.stormStrength = 1.0;
    } else {
      state.rainIntensity = 0.0;
      state.snowIntensity = 0.0;
      state.rainWetness = 0.0;
      state.stormStrength = 0.0;
    }
  }
}

async function selectRegion(region, fly = true) {
  state.regionId = region.id;
  state.regionName = region.name;
  state.lat = region.lat;
  state.lon = region.lon;
  state.snowAccum = region.baseline.condition === 'snow' ? 0.56 : 0.0;

  applyTelemetry({ ...region.baseline, source: 'Atmospheric Model', isLive: false }, true);
  globe.setFocusBeacon(state.lat, state.lon);
  if (fly) flyToRegion(state.lat, state.lon, state.cameraMode);

  // Fetch live Open-Meteo data in background (updates smoothly when resolved)
  const live = await fetchLiveWeather(region.lat, region.lon, region.baseline);
  if (state.regionId === region.id) {
    applyTelemetry(live, true);
  }
}

async function inspectCustomCoord(lat, lon) {
  state.regionId = `custom_${lat.toFixed(1)}_${lon.toFixed(1)}`;
  state.regionName = Math.abs(lat) > 66 ? 'Polar Region' : 'Selected Location';
  state.lat = lat;
  state.lon = lon;
  state.snowAccum = 0.0;

  const est = estimateClimatology(lat, lon);
  applyTelemetry(est, true);
  globe.setFocusBeacon(lat, lon);
  flyToRegion(lat, lon, state.cameraMode);

  const reqId = state.regionId;
  const live = await fetchLiveWeather(lat, lon, est);
  if (state.regionId === reqId) {
    applyTelemetry(live, true);
  }
}

function selectMode(mode) {
  const preset = WEATHER_MODES[mode];
  if (!preset) return;
  state.condition = mode;
  state.conditionLabel = preset.conditionLabel;
  state.rainIntensity = preset.rainIntensity;
  state.snowIntensity = preset.snowIntensity;
  if (mode === 'snow') {
    state.snowAccum = Math.max(state.snowAccum, preset.snowAccum);
    if (state.tempC > 1.0) {
      state.tempC = -1.8;
      state.feelsLikeC = -6.4;
      state.isLive = false;
      state.source = 'Simulation';
    }
  }
  state.windSpeedKmh = preset.windSpeedKmh;
  state.cloudCover = preset.cloudCover;
  state.stormStrength = preset.stormStrength;
  state.rainWetness = mode === 'thunderstorm' ? 1.0 : mode === 'rain' ? 0.85 : 0.0;
  state.visibilityKm = mode === 'snow' ? 3.8 : mode === 'thunderstorm' ? 5.2 : mode === 'rain' ? 7.6 : 16.0;
}

// ---------- Wire HUD ----------
const hud = createHUD(document.querySelector('#hud-root'), REGIONS, {
  onSelectRegion(region) {
    if (isCompactMobile()) hud.setSheetExpanded(false);
    selectRegion(region, true);
  },
  onSetCameraMode(mode) {
    if (isCompactMobile()) hud.setSheetExpanded(false);
    flyToRegion(state.lat, state.lon, mode, 1.05);
  },
  onSelectMode(mode) {
    selectMode(mode);
  },
  async onSyncLive() {
    const preset = REGIONS.find((r) => r.id === state.regionId);
    const live = await fetchLiveWeather(state.lat, state.lon, preset?.baseline || null, true);
    applyTelemetry(live, true);
  },
  onClearSnow() {
    state.snowAccum = 0.0;
  },
  onResetTimeNow() {
    const d = new Date();
    state.utcHours = d.getUTCHours() + d.getUTCMinutes() / 60;
    state.playTime = false;
  },
  onToggleTimePlay() {
    state.playTime = !state.playTime;
  },
  onSetUtcHour(h) {
    state.utcHours = ((h % 24) + 24) % 24;
  },
  onToggleLayer(layer) {
    state.layers[layer] = !state.layers[layer];
  },
  onParamChange(key, value) {
    state[key] = value;
    if (key === 'rainIntensity') {
      state.rainWetness = Math.min(1, value * 1.15);
      if (value > 0.1 && state.condition === 'clear') {
        state.condition = value > 0.82 ? 'thunderstorm' : 'rain';
        state.conditionLabel = state.condition === 'thunderstorm' ? 'Thunderstorm' : 'Rain';
      }
    } else if (key === 'snowIntensity' && value > 0.1 && state.condition === 'clear') {
      state.condition = 'snow';
      state.conditionLabel = 'Snowfall';
    } else if (key === 'windSpeedKmh' && value > 48 && state.rainIntensity < 0.08 && state.snowIntensity < 0.08) {
      state.condition = 'wind';
      state.conditionLabel = 'Gale Currents';
    }
  },
});

// Trigger initial live weather check silently for London
fetchLiveWeather(defaultRegion.lat, defaultRegion.lon, defaultRegion.baseline).then((live) => {
  if (state.regionId === defaultRegion.id) {
    applyTelemetry(live, true);
  }
});

// ---------- Raycasting Click-on-Globe Exploration ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = null;

renderer.domElement.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY, isTouch: e.pointerType === 'touch' };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downPos) return;
  const moveDist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  const tapLimit = downPos.isTouch ? 12 : 6;
  downPos = null;
  if (moveDist > tapLimit) return; // Dragged to orbit, ignore tap

  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  // Check preset pins first for effortless clicking
  if (state.layers.pins) {
    const pinDots = globe.pinEntries.map((p) => p.dot);
    const pinHits = raycaster.intersectObjects(pinDots, false);
    if (pinHits.length > 0) {
      const regionId = pinHits[0].object.userData.regionId;
      const found = REGIONS.find((r) => r.id === regionId);
      if (found) {
        selectRegion(found, true);
        return;
      }
    }
  }

  // Otherwise raycast onto the Earth sphere surface
  const hits = raycaster.intersectObject(globe.earthMesh, false);
  if (hits.length > 0) {
    const { lat, lon } = vector3ToLatLon(hits[0].point);
    // Snap if very close to a known preset station (< 4.2 degrees on touch)
    let closest = null;
    let bestD = isCompactMobile() ? 5.0 : 3.5;
    for (const r of REGIONS) {
      const d = Math.hypot(r.lat - lat, r.lon - lon);
      if (d < bestD) {
        bestD = d;
        closest = r;
      }
    }
    if (closest) selectRegion(closest, true);
    else inspectCustomCoord(lat, lon);
  }
});

// ---------- Window Resize / Mobile Orientation Change ----------
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = getIdealPixelRatio();
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h);
  controls.rotateSpeed = isCompactMobile() ? 0.62 : 0.52;
  globe.setPixelRatio(pr);
  rainSystem.setPixelRatio(pr);
  snowSystem.setPixelRatio(pr);

  if (state.cameraMode === 'globe' && !cameraAnim) {
    const dir = camera.position.clone().sub(controls.target).normalize();
    controls.target.set(0, getGlobeTargetYOffset(), 0);
    camera.position.copy(controls.target).addScaledVector(dir, getGlobeDistance());
    controls.update();
  }
});

// ---------- Main Render Loop ----------
const clock = new THREE.Clock();
const sunDirVec = new THREE.Vector3();
const focusDirVec = new THREE.Vector3();
let hudAccumTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // Optional smooth time-lapse day/night cycle
  if (state.playTime) {
    state.utcHours = (state.utcHours + dt * 0.85) % 24;
  }

  // Progressive automatic snow accumulation when snow is falling
  if (state.layers.snow && state.snowIntensity > 0.05) {
    state.snowAccum = Math.min(1.0, state.snowAccum + dt * 0.022 * state.snowIntensity);
  }

  // Smooth fly-to camera transition
  if (cameraAnim) {
    const rawT = (performance.now() - cameraAnim.startTime) / cameraAnim.durationMs;
    const t = Math.min(1, rawT);
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    if (cameraAnim.sphericalOrbit) {
      // Arc gracefully around globe instead of cutting straight through Earth
      const sDir = cameraAnim.startPos.clone().normalize();
      const eDir = cameraAnim.endPos.clone().normalize();
      const sLen = cameraAnim.startPos.length();
      const eLen = cameraAnim.endPos.length();
      const dir = new THREE.Vector3().copy(sDir).lerp(eDir, ease).normalize();
      const radius = THREE.MathUtils.lerp(sLen, eLen, ease) + Math.sin(ease * Math.PI) * 0.45;
      camera.position.copy(dir.multiplyScalar(radius));
    } else {
      camera.position.lerpVectors(cameraAnim.startPos, cameraAnim.endPos, ease);
    }
    controls.target.lerpVectors(cameraAnim.startTarget, cameraAnim.endTarget, ease);
    if (t >= 1) cameraAnim = null;
  }

  controls.update();

  // Real-time Solar vector & local elevation
  const sunData = getSunDirection(state.utcHours, 356);
  sunDirVec.set(sunData.dir.x, sunData.dir.y, sunData.dir.z).normalize();
  const solarElevCos = getLocalSolarElevation(state.lat, state.lon, state.utcHours, 356);

  // Smoothly blend lighting palette toward active weather condition
  const targetPal = weatherPalettes[state.condition] || weatherPalettes.clear;
  const lerpRate = Math.min(1, dt * 3.0);
  currentPalette.sun.lerp(targetPal.sun, lerpRate);
  currentPalette.ambient.lerp(targetPal.ambient, lerpRate);
  currentPalette.tint.lerp(targetPal.tint, lerpRate);
  currentPalette.cloudTint.lerp(targetPal.cloudTint, lerpRate);
  currentPalette.atmoDay.lerp(targetPal.atmoDay, lerpRate);
  currentPalette.atmoIntensity = THREE.MathUtils.lerp(currentPalette.atmoIntensity, targetPal.atmoIntensity, lerpRate);

  // Shift exposure gently for time of day / storminess
  const stormDim = state.condition === 'thunderstorm' ? 0.94 : state.condition === 'rain' ? 0.98 : 1.04;
  renderer.toneMappingExposure = THREE.MathUtils.lerp(renderer.toneMappingExposure, 1.12 * stormDim, lerpRate);

  // Update Weather Particle Systems
  const rainOut = rainSystem.update(dt, state);
  snowSystem.update(dt, elapsed, state, currentPalette.sun);
  windSystem.update(elapsed, state);

  // Push live uniforms to Earth, Clouds, and Atmospheric Scattering Shaders
  const fPos = latLonToVector3(state.lat, state.lon, 1.0);
  focusDirVec.set(fPos.x, fPos.y, fPos.z).normalize();

  const eu = globe.earthUniforms;
  eu.uSunDir.value.copy(sunDirVec);
  eu.uSunColor.value.copy(currentPalette.sun);
  eu.uAmbientColor.value.copy(currentPalette.ambient);
  eu.uWeatherTint.value.copy(currentPalette.tint);
  eu.uCloudCoverage.value = state.cloudCover;
  eu.uSnowAccum.value = state.layers.snow ? state.snowAccum : 0.0;
  eu.uRainWetness.value = state.layers.rain ? state.rainWetness : 0.0;
  eu.uLightningFlash.value = rainOut.lightningFlash;
  eu.uShowCityLights.value = state.layers.cityLights ? 1.0 : 0.0;
  eu.uShowBorders.value = state.layers.borders ? 0.55 : 0.0;
  eu.uFocusDir.value.copy(focusDirVec);
  eu.uFocusStormStrength.value = state.stormStrength;

  const cu = globe.cloudUniforms;
  cu.uCloudTint.value.copy(currentPalette.cloudTint);
  cu.uCoverage.value = state.cloudCover;

  globe.atmoOuterUniforms.uColorDay.value.copy(currentPalette.atmoDay);
  globe.atmoOuterUniforms.uIntensity.value = currentPalette.atmoIntensity;
  globe.atmoInnerUniforms.uColorDay.value.copy(currentPalette.atmoDay);

  globe.update(elapsed, state, sunDirVec);
  skyDome.update(dt, elapsed, camera, state, sunDirVec, focusDirVec, solarElevCos, rainOut.lightningFlash);
  const starVis = state.cameraMode === 'focus' && solarElevCos > -0.08 ? 0 : 1;
  globe.setStarVisibility(starVis);

  // Throttled HUD update (~15 Hz keeps DOM buttery smooth)
  hudAccumTimer += dt;
  if (hudAccumTimer >= 0.066) {
    hudAccumTimer = 0;
    hud.update(state, solarElevCos);
  }

  renderer.render(scene, camera);
}

// Initial HUD paint & kick off loop
hud.update(state, getLocalSolarElevation(state.lat, state.lon, state.utcHours, 356));
animate();
