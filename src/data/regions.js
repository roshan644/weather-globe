/**
 * Curated global atmospheric stations spanning diverse latitudes, hemispheres, and climates.
 * Each region includes realistic seasonal (December) baseline telemetry used as immediate
 * initial state and seamless offline fallback if the Open-Meteo API is unreachable.
 */
export const REGIONS = [
  {
    id: 'london',
    name: 'London',
    country: 'United Kingdom',
    lat: 51.51,
    lon: -0.13,
    climate: 'North Atlantic Maritime',
    baseline: {
      tempC: 7.4,
      feelsLikeC: 4.1,
      humidity: 86,
      pressureHpa: 1004,
      windSpeedKmh: 28,
      windDirDeg: 242,
      cloudCover: 84,
      precipMm: 3.4,
      visibilityKm: 7.2,
      condition: 'rain',
      conditionLabel: 'Steady Rain',
    },
  },
  {
    id: 'reykjavik',
    name: 'Reykjavik',
    country: 'Iceland',
    lat: 64.15,
    lon: -21.94,
    climate: 'Sub-Arctic Polar Vortex',
    baseline: {
      tempC: -3.2,
      feelsLikeC: -9.8,
      humidity: 88,
      pressureHpa: 989,
      windSpeedKmh: 36,
      windDirDeg: 315,
      cloudCover: 90,
      precipMm: 2.1,
      visibilityKm: 3.6,
      condition: 'snow',
      conditionLabel: 'Heavy Snowfall',
    },
  },
  {
    id: 'new_york',
    name: 'New York',
    country: 'United States',
    lat: 40.71,
    lon: -74.01,
    climate: 'Mid-Latitude Westerlies',
    baseline: {
      tempC: 2.8,
      feelsLikeC: -1.9,
      humidity: 64,
      pressureHpa: 1018,
      windSpeedKmh: 24,
      windDirDeg: 288,
      cloudCover: 46,
      precipMm: 0.0,
      visibilityKm: 16.0,
      condition: 'wind',
      conditionLabel: 'Crisp & Breezy',
    },
  },
  {
    id: 'singapore',
    name: 'Singapore',
    country: 'Singapore',
    lat: 1.35,
    lon: 103.82,
    climate: 'Equatorial Convective',
    baseline: {
      tempC: 27.6,
      feelsLikeC: 32.1,
      humidity: 84,
      pressureHpa: 1007,
      windSpeedKmh: 22,
      windDirDeg: 45,
      cloudCover: 92,
      precipMm: 8.6,
      visibilityKm: 6.4,
      condition: 'thunderstorm',
      conditionLabel: 'Convective Storm',
    },
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    country: 'Japan',
    lat: 35.68,
    lon: 139.69,
    climate: 'Pacific Jet Stream',
    baseline: {
      tempC: 9.2,
      feelsLikeC: 7.4,
      humidity: 58,
      pressureHpa: 1022,
      windSpeedKmh: 19,
      windDirDeg: 305,
      cloudCover: 34,
      precipMm: 0.0,
      visibilityKm: 16.0,
      condition: 'clear',
      conditionLabel: 'Clear & Crisp',
    },
  },
  {
    id: 'mumbai',
    name: 'Mumbai',
    country: 'India',
    lat: 19.08,
    lon: 72.88,
    climate: 'Tropical Coastal',
    baseline: {
      tempC: 26.8,
      feelsLikeC: 28.4,
      humidity: 66,
      pressureHpa: 1014,
      windSpeedKmh: 16,
      windDirDeg: 332,
      cloudCover: 28,
      precipMm: 0.0,
      visibilityKm: 11.5,
      condition: 'clear',
      conditionLabel: 'Warm & Hazy',
    },
  },
  {
    id: 'san_francisco',
    name: 'San Francisco',
    country: 'United States',
    lat: 37.77,
    lon: -122.42,
    climate: 'Marine Pacific Front',
    baseline: {
      tempC: 12.1,
      feelsLikeC: 10.6,
      humidity: 78,
      pressureHpa: 1016,
      windSpeedKmh: 31,
      windDirDeg: 278,
      cloudCover: 64,
      precipMm: 0.8,
      visibilityKm: 10.8,
      condition: 'rain',
      conditionLabel: 'Passing Showers',
    },
  },
  {
    id: 'cairo',
    name: 'Cairo',
    country: 'Egypt',
    lat: 30.04,
    lon: 31.24,
    climate: 'Arid Subtropical High',
    baseline: {
      tempC: 18.4,
      feelsLikeC: 17.8,
      humidity: 42,
      pressureHpa: 1021,
      windSpeedKmh: 14,
      windDirDeg: 15,
      cloudCover: 12,
      precipMm: 0.0,
      visibilityKm: 14.0,
      condition: 'clear',
      conditionLabel: 'Clear Skies',
    },
  },
  {
    id: 'sydney',
    name: 'Sydney',
    country: 'Australia',
    lat: -33.87,
    lon: 151.21,
    climate: 'Southern Hemisphere Trades',
    baseline: {
      tempC: 24.5,
      feelsLikeC: 25.1,
      humidity: 61,
      pressureHpa: 1015,
      windSpeedKmh: 21,
      windDirDeg: 112,
      cloudCover: 36,
      precipMm: 0.0,
      visibilityKm: 16.0,
      condition: 'clear',
      conditionLabel: 'Coastal Sunshine',
    },
  },
  {
    id: 'ushuaia',
    name: 'Ushuaia',
    country: 'Argentina',
    lat: -54.80,
    lon: -68.30,
    climate: 'Roaring Fifties Gale Belt',
    baseline: {
      tempC: 6.4,
      feelsLikeC: 0.9,
      humidity: 76,
      pressureHpa: 992,
      windSpeedKmh: 48,
      windDirDeg: 262,
      cloudCover: 78,
      precipMm: 1.2,
      visibilityKm: 9.2,
      condition: 'wind',
      conditionLabel: 'Strong Westerlies',
    },
  },
];

export const WEATHER_MODES = {
  clear: {
    label: 'Clear',
    cloudCover: 0.24,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    snowAccum: 0.0,
    windSpeedKmh: 14,
    stormStrength: 0.0,
    conditionLabel: 'Clear Skies',
  },
  rain: {
    label: 'Rain',
    cloudCover: 0.78,
    rainIntensity: 0.78,
    snowIntensity: 0.0,
    snowAccum: 0.0,
    windSpeedKmh: 26,
    stormStrength: 0.78,
    conditionLabel: 'Heavy Rain',
  },
  thunderstorm: {
    label: 'Storm',
    cloudCover: 0.92,
    rainIntensity: 1.0,
    snowIntensity: 0.0,
    snowAccum: 0.0,
    windSpeedKmh: 44,
    stormStrength: 1.15,
    conditionLabel: 'Thunderstorm',
  },
  snow: {
    label: 'Snow',
    cloudCover: 0.82,
    rainIntensity: 0.0,
    snowIntensity: 0.88,
    snowAccum: 0.65,
    windSpeedKmh: 22,
    stormStrength: 0.65,
    conditionLabel: 'Snowfall',
  },
  wind: {
    label: 'Wind',
    cloudCover: 0.56,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    snowAccum: 0.0,
    windSpeedKmh: 62,
    stormStrength: 1.0,
    conditionLabel: 'Gale Currents',
  },
};

/**
 * Convert WMO weather interpretation code (from Open-Meteo) to our 3D condition mode + label.
 */
export function mapWmoCode(code, windSpeedKmh = 15) {
  if (code === 0) return { condition: windSpeedKmh > 38 ? 'wind' : 'clear', conditionLabel: 'Clear Sky' };
  if (code === 1) return { condition: windSpeedKmh > 38 ? 'wind' : 'clear', conditionLabel: 'Mainly Clear' };
  if (code === 2) return { condition: windSpeedKmh > 38 ? 'wind' : 'clear', conditionLabel: 'Partly Cloudy' };
  if (code === 3) return { condition: windSpeedKmh > 36 ? 'wind' : 'clear', conditionLabel: 'Overcast' };
  if (code === 45 || code === 48) return { condition: 'clear', conditionLabel: 'Fog & Mist' };
  if (code >= 51 && code <= 57) return { condition: 'rain', conditionLabel: 'Light Drizzle' };
  if (code >= 61 && code <= 65) return { condition: 'rain', conditionLabel: code === 65 ? 'Heavy Rain' : 'Rain' };
  if (code >= 66 && code <= 67) return { condition: 'rain', conditionLabel: 'Freezing Rain' };
  if (code >= 71 && code <= 77) return { condition: 'snow', conditionLabel: code === 75 ? 'Heavy Snow' : 'Snowfall' };
  if (code >= 80 && code <= 82) return { condition: 'rain', conditionLabel: 'Rain Showers' };
  if (code >= 85 && code <= 86) return { condition: 'snow', conditionLabel: 'Snow Showers' };
  if (code >= 95) return { condition: 'thunderstorm', conditionLabel: 'Thunderstorm' };
  return { condition: windSpeedKmh > 38 ? 'wind' : 'clear', conditionLabel: 'Variable' };
}

export function windDegToCompass(deg) {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return dirs[idx];
}

/**
 * Synthesize plausible climatological telemetry for any arbitrary clicked (lat, lon).
 */
export function estimateClimatology(lat, lon) {
  const absLat = Math.abs(lat);
  // December solstice seasonal temperature gradient (colder north, warmer south)
  const seasonShift = lat >= 0 ? -12 * Math.sin((absLat * Math.PI) / 180) : 7 * Math.sin((absLat * Math.PI) / 180);
  const baseTemp = 28 - absLat * 0.56 + seasonShift + Math.sin(lon * 0.11) * 2.5;
  const tempC = Math.round(baseTemp * 10) / 10;

  let condition = 'clear';
  let conditionLabel = 'Partly Cloudy';
  let precipMm = 0.0;
  let cloudCover = 38;
  let windSpeedKmh = Math.round(14 + Math.sin((absLat / 90) * Math.PI * 2) * 14 + Math.abs(Math.cos(lon * 0.08)) * 12);

  if (absLat < 12) {
    condition = Math.sin(lon * 0.25) > 0.2 ? 'thunderstorm' : 'rain';
    conditionLabel = condition === 'thunderstorm' ? 'Tropical Storm' : 'Equatorial Showers';
    cloudCover = 82;
    precipMm = condition === 'thunderstorm' ? 7.2 : 2.8;
  } else if (tempC < 1.5 && absLat > 48) {
    condition = 'snow';
    conditionLabel = 'Snowfall';
    cloudCover = 78;
    precipMm = 1.8;
  } else if (absLat > 42 && absLat < 62) {
    condition = windSpeedKmh > 32 ? 'wind' : 'rain';
    conditionLabel = condition === 'wind' ? 'Strong Westerlies' : 'Passing Front';
    cloudCover = 70;
    precipMm = condition === 'rain' ? 1.9 : 0.0;
  } else {
    cloudCover = 28;
    conditionLabel = absLat < 32 ? 'Clear & Warm' : 'Fair Conditions';
  }

  return {
    tempC,
    feelsLikeC: Math.round((tempC - windSpeedKmh * 0.09) * 10) / 10,
    humidity: Math.round(Math.max(26, Math.min(94, 82 - Math.abs(absLat - 22) * 0.45 + precipMm * 3))),
    pressureHpa: Math.round(1013 + (condition === 'clear' ? 7 : condition === 'thunderstorm' ? -11 : -5)),
    windSpeedKmh,
    windDirDeg: absLat < 30 ? 68 : absLat < 62 ? 258 : 82,
    cloudCover,
    precipMm,
    visibilityKm: condition === 'clear' ? 16.0 : condition === 'snow' ? 4.2 : 8.5,
    condition,
    conditionLabel,
    source: 'Atmospheric Model',
    isLive: false,
  };
}
