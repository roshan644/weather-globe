import { mapWmoCode, estimateClimatology } from './regions.js';

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map();

/**
 * Map wttr.in / WorldWeatherOnline weather code to our 3D condition mode.
 */
function mapWttrCode(codeStr, desc = '', windSpeedKmh = 15) {
  const code = Number(codeStr);
  const d = desc.toLowerCase();
  if (d.includes('thunder') || [200, 386, 389, 392, 395].includes(code)) {
    return { condition: 'thunderstorm', conditionLabel: desc.trim() || 'Thunderstorm' };
  }
  if (
    d.includes('snow') ||
    d.includes('blizzard') ||
    d.includes('sleet') ||
    [179, 182, 185, 227, 230, 320, 323, 326, 329, 332, 335, 338, 350, 362, 365, 368, 371, 374, 377].includes(code)
  ) {
    return { condition: 'snow', conditionLabel: desc.trim() || 'Snowfall' };
  }
  if (
    d.includes('rain') ||
    d.includes('drizzle') ||
    d.includes('shower') ||
    [176, 263, 266, 281, 284, 293, 296, 299, 302, 305, 308, 311, 314, 317, 353, 356, 359].includes(code)
  ) {
    return { condition: 'rain', conditionLabel: desc.trim() || 'Rain' };
  }
  if (windSpeedKmh > 38) {
    return { condition: 'wind', conditionLabel: desc.trim() || 'Windy' };
  }
  return { condition: 'clear', conditionLabel: desc.trim() || 'Clear' };
}

async function fetchJsonWithTimeout(url, timeoutMs = 4800) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

async function fetchFromOpenMeteo(lat, lon) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m` +
    `&wind_speed_unit=kmh&timezone=auto`;

  const json = await fetchJsonWithTimeout(url, 4200);
  const cur = json?.current;
  if (!cur) throw new Error('Missing current telemetry');

  const windSpeedKmh = Math.round(cur.wind_speed_10m ?? 15);
  const { condition, conditionLabel } = mapWmoCode(cur.weather_code ?? 0, windSpeedKmh);
  return {
    tempC: Math.round((cur.temperature_2m ?? 15) * 10) / 10,
    feelsLikeC: Math.round((cur.apparent_temperature ?? cur.temperature_2m ?? 15) * 10) / 10,
    humidity: Math.round(cur.relative_humidity_2m ?? 60),
    pressureHpa: Math.round(cur.pressure_msl ?? 1013),
    windSpeedKmh,
    windDirDeg: Math.round(cur.wind_direction_10m ?? 240),
    cloudCover: Math.round(cur.cloud_cover ?? 40),
    precipMm: Math.round((cur.precipitation ?? 0) * 10) / 10,
    visibilityKm:
      condition === 'snow' ? 4.5 : condition === 'thunderstorm' ? 5.8 : condition === 'rain' ? 8.2 : 16.0,
    condition,
    conditionLabel,
    source: 'Open-Meteo Live',
    isLive: true,
  };
}

async function fetchFromWttr(lat, lon) {
  const url = `https://wttr.in/${lat.toFixed(2)},${lon.toFixed(2)}?format=j1`;
  const json = await fetchJsonWithTimeout(url, 5500);
  const cur = json?.current_condition?.[0];
  if (!cur) throw new Error('Missing wttr current_condition');

  const desc = cur.weatherDesc?.[0]?.value || '';
  const windSpeedKmh = Math.round(Number(cur.windspeedKmph ?? 12));
  const { condition, conditionLabel } = mapWttrCode(cur.weatherCode, desc, windSpeedKmh);

  return {
    tempC: Math.round(Number(cur.temp_C ?? 15) * 10) / 10,
    feelsLikeC: Math.round(Number(cur.FeelsLikeC ?? cur.temp_C ?? 15) * 10) / 10,
    humidity: Math.round(Number(cur.humidity ?? 60)),
    pressureHpa: Math.round(Number(cur.pressure ?? 1013)),
    windSpeedKmh,
    windDirDeg: Math.round(Number(cur.winddirDegree ?? 240)),
    cloudCover: Math.round(Number(cur.cloudcover ?? 40)),
    precipMm: Math.round(Number(cur.precipMM ?? 0) * 10) / 10,
    visibilityKm: Math.round(Number(cur.visibility ?? 10) * 10) / 10,
    condition,
    conditionLabel,
    source: 'wttr.in Live',
    isLive: true,
  };
}

// Track temporary Open-Meteo 429 cooldown so requests switch immediately to wttr.in without lag
let openMeteoCooldownUntil = 0;

/**
 * Fetch real-time atmospheric telemetry with dual live providers:
 *   1. Open-Meteo (primary, free, no API key)
 *   2. wttr.in (automatic live backup when Open-Meteo is rate-limited)
 *   3. Climatological model baseline (offline fallback only)
 */
export async function fetchLiveWeather(lat, lon, fallbackData = null, forceRefresh = false) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (!forceRefresh) {
    const cached = cache.get(key);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return cached.data;
    }
  }

  // Provider 1: Open-Meteo
  if (Date.now() > openMeteoCooldownUntil) {
    try {
      const data = await fetchFromOpenMeteo(lat, lon);
      cache.set(key, { ts: Date.now(), data });
      return data;
    } catch (err) {
      if (String(err?.message).includes('429')) {
        openMeteoCooldownUntil = Date.now() + 15 * 60 * 1000;
      }
    }
  }

  // Provider 2: wttr.in live CORS-enabled fallback
  try {
    const data = await fetchFromWttr(lat, lon);
    cache.set(key, { ts: Date.now(), data });
    return data;
  } catch {
    // Provider 3: Offline climatology model fallback
    return fallbackData
      ? { ...fallbackData, source: 'Atmospheric Model', isLive: false }
      : estimateClimatology(lat, lon);
  }
}
