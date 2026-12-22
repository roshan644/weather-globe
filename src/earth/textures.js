import * as THREE from 'three';
import { feature, mesh as topoMesh } from 'topojson-client';
import { geoEquirectangular, geoPath, geoGraticule10 } from 'd3-geo';
import countries50m from 'world-atlas/countries-50m.json';

// Deterministic fast hash for seamless periodic 2D value noise (periodic in x = longitude)
function hash2Periodic(ix, iy, periodX) {
  const x = ((ix % periodX) + periodX) % periodX;
  let n = Math.imul(x, 374761393) + Math.imul(iy, 668265263);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function valueNoisePeriodic(x, y, periodX) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2Periodic(ix, iy, periodX);
  const b = hash2Periodic(ix + 1, iy, periodX);
  const c = hash2Periodic(ix, iy + 1, periodX);
  const d = hash2Periodic(ix + 1, iy + 1, periodX);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function fbmPeriodic(lonNorm, latNorm, baseFreqX, baseFreqY, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseFreqX;
  let fy = baseFreqY;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoisePeriodic(lonNorm * fx, latNorm * fy, Math.round(fx));
    norm += amp;
    fx *= 2;
    fy *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

// Wrap-around longitudinal distance in degrees
function lonDist(a, b) {
  let d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function gaussian2D(lat, lon, cLat, cLon, sLat, sLon, weight = 1) {
  const dLat = (lat - cLat) / sLat;
  const dLon = lonDist(lon, cLon) / sLon;
  return weight * Math.exp(-0.5 * (dLat * dLat + dLon * dLon));
}

// Major desert / arid belts (approximate geographic Gaussians)
const DESERT_BELTS = [
  [23, 12, 9.5, 24, 1.15],    // Sahara
  [22, 46, 8, 12, 1.05],      // Arabian
  [30, 56, 6, 9, 0.85],       // Iranian / Lut
  [27, 71, 4.5, 5, 0.72],     // Thar
  [41, 100, 6, 15, 0.92],     // Gobi / Taklamakan
  [42, 62, 6, 11, 0.72],      // Kyzylkum / Karakum
  [-24, 134, 9, 17, 1.0],     // Australian Outback
  [-24, 21, 7, 7, 0.78],      // Kalahari / Namib
  [-22, -69, 9, 2.5, 0.9],    // Atacama
  [34, -112, 6.5, 7, 0.8],    // Sonoran / Mojave
  [42, -108, 7, 8, 0.5],      // Great Basin
  [-45, -69, 6, 3.5, 0.55],   // Patagonia steppe
];

// Major tropical rainforest zones
const RAINFOREST_BELTS = [
  [-3, -62, 9, 14, 1.15],     // Amazon
  [0, 21, 7.5, 11, 1.0],      // Congo
  [1, 112, 7.5, 16, 1.0],     // SE Asia / Borneo / Sumatra
  [-5, 141, 4.5, 8, 0.85],    // Papua New Guinea
  [10, -83, 4.5, 6, 0.75],    // Central America
  [14, 103, 6, 7, 0.7],       // Indochina
  [-19, 47, 5, 2.2, 0.7],     // Madagascar East
];

// Major mountain ranges for relief bump, highlands, and snow-capped peaks
const MOUNTAIN_RANGES = [
  [32, 86, 6.5, 15, 1.25],    // Tibetan Plateau / Himalayas
  [36, 73, 4.5, 6, 1.05],     // Karakoram / Pamir / Hindu Kush
  [46, 10, 2.2, 6.5, 0.75],   // Alps
  [42, 44, 2.0, 5.5, 0.68],   // Caucasus
  [45, -111, 10, 5.5, 0.82],  // Rockies
  [37, -119, 5.5, 2.5, 0.65], // Sierra Nevada
  [63, -150, 3.2, 7, 0.8],    // Alaska Range
  [-18, -70, 12, 2.6, 1.05],  // Central Andes
  [-38, -71, 11, 2.2, 0.85],  // Southern Andes
  [8, 39, 6, 4.5, 0.62],      // Ethiopian Highlands
  [-2, 36, 7, 3.2, 0.52],     // East African Rift
  [33, -4, 2.5, 5, 0.45],     // Atlas
  [43, 18, 3, 4.5, 0.42],     // Dinaric / Balkans
  [36, 138, 3.5, 2.5, 0.52],  // Japanese Alps
  [-44, 169, 3.2, 2, 0.65],   // Southern Alps NZ
  [64, 14, 7, 3.2, 0.58],     // Scandinavian Mountains
  [63, 140, 6, 12, 0.55],     // Siberian Ranges
  [21, -101, 6, 4, 0.5],      // Sierra Madre
  [60, 59, 8, 2.5, 0.4],      // Urals
];

// Real-world major metropolitan areas for realistic night lights [lat, lon, intensity, spreadDeg]
const CITY_CLUSTERS = [
  // North America
  [40.71, -74.01, 1.0, 1.8], [42.36, -71.06, 0.72, 1.4], [39.95, -75.17, 0.75, 1.3],
  [38.91, -77.04, 0.78, 1.4], [43.65, -79.38, 0.72, 1.3], [45.50, -73.57, 0.6, 1.2],
  [41.88, -87.63, 0.88, 1.6], [42.33, -83.05, 0.65, 1.3], [33.75, -84.39, 0.72, 1.5],
  [25.76, -80.19, 0.76, 1.2], [29.76, -95.37, 0.85, 1.6], [32.78, -96.80, 0.82, 1.6],
  [34.05, -118.24, 1.0, 1.8], [32.72, -117.16, 0.7, 1.2], [37.77, -122.42, 0.88, 1.4],
  [47.61, -122.33, 0.68, 1.3], [33.45, -112.07, 0.7, 1.3], [36.17, -115.14, 0.65, 1.0],
  [39.74, -104.99, 0.65, 1.3], [19.43, -99.13, 0.92, 1.5], [20.66, -103.35, 0.55, 1.1],
  [25.69, -100.32, 0.58, 1.1], [49.28, -123.12, 0.55, 1.1], [38.63, -90.20, 0.55, 1.3],
  [28.54, -81.38, 0.6, 1.2], [35.23, -80.84, 0.55, 1.2],
  // South America
  [-23.55, -46.63, 0.95, 1.6], [-22.91, -43.17, 0.78, 1.3], [-19.92, -43.94, 0.58, 1.1],
  [-34.60, -58.38, 0.88, 1.4], [-33.45, -70.67, 0.66, 1.1], [-12.05, -77.04, 0.6, 1.1],
  [4.71, -74.07, 0.6, 1.1], [10.48, -66.90, 0.55, 1.1], [-15.79, -47.88, 0.55, 1.1],
  [-30.03, -51.23, 0.52, 1.1], [-3.73, -38.53, 0.48, 1.0], [-8.05, -34.88, 0.48, 1.0],
  // Europe
  [51.51, -0.13, 1.0, 1.6], [53.48, -2.24, 0.76, 1.3], [48.86, 2.35, 0.98, 1.6],
  [50.85, 4.35, 0.85, 1.3], [52.37, 4.90, 0.88, 1.3], [51.23, 6.78, 0.9, 1.5],
  [52.52, 13.41, 0.82, 1.5], [48.14, 11.58, 0.75, 1.4], [45.46, 9.19, 0.92, 1.5],
  [41.90, 12.50, 0.76, 1.3], [40.85, 14.27, 0.66, 1.1], [40.42, -3.70, 0.78, 1.3],
  [41.39, 2.17, 0.72, 1.2], [38.72, -9.14, 0.6, 1.0], [50.08, 14.44, 0.64, 1.2],
  [48.21, 16.37, 0.65, 1.2], [47.50, 19.04, 0.6, 1.2], [52.23, 21.01, 0.68, 1.3],
  [55.76, 37.62, 0.92, 1.7], [59.93, 30.34, 0.68, 1.3], [50.45, 30.52, 0.6, 1.3],
  [44.43, 26.10, 0.52, 1.1], [37.98, 23.73, 0.6, 1.1], [41.01, 28.98, 0.88, 1.4],
  [59.33, 18.07, 0.62, 1.2], [55.68, 12.57, 0.6, 1.1], [59.91, 10.75, 0.5, 1.0],
  [53.35, -6.26, 0.52, 1.0], [45.76, 4.84, 0.65, 1.2], [43.30, 5.37, 0.6, 1.1],
  [47.37, 8.54, 0.66, 1.1], [64.15, -21.94, 0.38, 0.8],
  // Middle East & Africa
  [30.04, 31.24, 0.98, 1.4], [31.20, 29.92, 0.68, 1.1], [32.09, 34.78, 0.72, 1.1],
  [33.89, 35.50, 0.55, 0.9], [33.31, 44.37, 0.62, 1.2], [35.69, 51.39, 0.72, 1.4],
  [25.20, 55.27, 0.88, 1.3], [24.71, 46.68, 0.72, 1.3], [21.49, 39.19, 0.58, 1.1],
  [29.38, 47.98, 0.62, 1.0], [25.29, 51.53, 0.62, 0.9], [39.93, 32.86, 0.6, 1.2],
  [33.57, -7.59, 0.56, 1.1], [36.75, 3.06, 0.54, 1.1], [36.81, 10.18, 0.5, 1.0],
  [6.52, 3.38, 0.72, 1.3], [-26.20, 28.05, 0.75, 1.3], [-33.92, 18.42, 0.52, 1.0],
  [-1.29, 36.82, 0.45, 1.0], [9.03, 38.74, 0.38, 1.0], [15.50, 32.56, 0.42, 1.0],
  // South & East Asia
  [28.61, 77.21, 1.0, 2.0], [19.08, 72.88, 0.95, 1.6], [12.97, 77.59, 0.82, 1.5],
  [13.08, 80.27, 0.76, 1.4], [17.39, 78.49, 0.78, 1.4], [22.57, 88.36, 0.86, 1.6],
  [23.02, 72.57, 0.78, 1.5], [26.85, 80.95, 0.76, 1.8], [25.59, 85.14, 0.68, 1.6],
  [24.86, 67.00, 0.72, 1.3], [31.52, 74.36, 0.78, 1.5], [23.81, 90.41, 0.74, 1.3],
  [13.76, 100.50, 0.8, 1.4], [10.82, 106.63, 0.72, 1.3], [21.03, 105.85, 0.65, 1.3],
  [3.14, 101.69, 0.7, 1.2], [1.35, 103.82, 0.88, 1.0], [-6.21, 106.85, 0.84, 1.5],
  [14.60, 120.98, 0.74, 1.2], [39.90, 116.41, 1.0, 1.9], [39.34, 117.36, 0.78, 1.4],
  [31.23, 121.47, 1.0, 1.9], [32.06, 118.80, 0.78, 1.5], [30.27, 120.16, 0.75, 1.4],
  [22.32, 114.17, 0.96, 1.5], [23.13, 113.26, 0.92, 1.6], [30.57, 104.07, 0.72, 1.5],
  [29.56, 106.55, 0.7, 1.4], [30.59, 114.31, 0.74, 1.5], [34.34, 108.94, 0.64, 1.4],
  [36.65, 117.12, 0.72, 1.6], [34.75, 113.62, 0.7, 1.5], [41.80, 123.43, 0.66, 1.5],
  [45.80, 126.53, 0.56, 1.3], [25.03, 121.57, 0.82, 1.1], [37.57, 126.98, 0.96, 1.3],
  [35.18, 129.08, 0.7, 1.0], [35.68, 139.69, 1.0, 1.6], [34.69, 135.50, 0.9, 1.4],
  [35.18, 136.91, 0.75, 1.2], [33.59, 130.40, 0.64, 1.1], [43.06, 141.35, 0.52, 1.0],
  // Oceania
  [-33.87, 151.21, 0.8, 1.3], [-37.81, 144.96, 0.72, 1.2], [-27.47, 153.03, 0.6, 1.1],
  [-31.95, 115.86, 0.5, 1.0], [-36.85, 174.76, 0.48, 0.9], [-34.93, 138.60, 0.42, 0.9],
];

/**
 * Generates high-resolution equirectangular PBR + semantic Earth textures
 * from real TopoJSON world geography (world-atlas/countries-50m.json).
 */
export function generateEarthTextures() {
  const width = 2048;
  const height = 1024;

  const countries = feature(countries50m, countries50m.objects.countries);
  const landBorders = topoMesh(countries50m, countries50m.objects.countries, (a, b) => a !== b);

  // Equirectangular projection matched 1:1 with SphereGeometry UVs
  const projection = geoEquirectangular()
    .scale(width / (2 * Math.PI))
    .translate([width / 2, height / 2]);

  // 1. Crisp Land Mask (used for exact ocean vs land classification + continental shelf bathymetry)
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext('2d');
  maskCtx.fillStyle = '#000000';
  maskCtx.fillRect(0, 0, width, height);

  const maskPath = geoPath(projection, maskCtx);
  maskCtx.fillStyle = '#ffffff';
  maskCtx.beginPath();
  maskPath(countries);
  maskCtx.fill();

  // 2. Blurred Shelf Distance Canvas (gives beautiful shallow turquoise coastal shelves!)
  const shelfCanvas = document.createElement('canvas');
  shelfCanvas.width = width / 2;
  shelfCanvas.height = height / 2;
  const shelfCtx = shelfCanvas.getContext('2d');
  shelfCtx.fillStyle = '#000000';
  shelfCtx.fillRect(0, 0, shelfCanvas.width, shelfCanvas.height);
  shelfCtx.filter = 'blur(7px)';
  shelfCtx.drawImage(maskCanvas, 0, 0, shelfCanvas.width, shelfCanvas.height);
  shelfCtx.filter = 'none';

  // Upsample back to read smooth shelf value
  const shelfFull = document.createElement('canvas');
  shelfFull.width = width;
  shelfFull.height = height;
  const sfCtx = shelfFull.getContext('2d');
  sfCtx.drawImage(shelfCanvas, 0, 0, width, height);
  const shelfPixels = sfCtx.getImageData(0, 0, width, height).data;

  // Read wider ocean distance blur for deep abyssal shading
  const deepCanvas = document.createElement('canvas');
  deepCanvas.width = width / 4;
  deepCanvas.height = height / 4;
  const deepCtx = deepCanvas.getContext('2d');
  deepCtx.fillStyle = '#000000';
  deepCtx.fillRect(0, 0, deepCanvas.width, deepCanvas.height);
  deepCtx.filter = 'blur(12px)';
  deepCtx.drawImage(maskCanvas, 0, 0, deepCanvas.width, deepCanvas.height);
  deepCtx.filter = 'none';

  const deepFull = document.createElement('canvas');
  deepFull.width = width;
  deepFull.height = height;
  const dfCtx = deepFull.getContext('2d');
  dfCtx.drawImage(deepCanvas, 0, 0, width, height);
  const deepPixels = dfCtx.getImageData(0, 0, width, height).data;

  const maskPixels = maskCtx.getImageData(0, 0, width, height).data;

  // 3. Output Albedo, Data (R=isOcean, G=roughness, B=elevation), Bump, Night Lights canvases
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const albedoCtx = albedoCanvas.getContext('2d');
  const albedoImg = albedoCtx.createImageData(width, height);
  const aData = albedoImg.data;

  const dataCanvas = document.createElement('canvas');
  dataCanvas.width = width;
  dataCanvas.height = height;
  const dataCtx = dataCanvas.getContext('2d');
  const dataImg = dataCtx.createImageData(width, height);
  const dData = dataImg.data;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext('2d');
  const bumpImg = bumpCtx.createImageData(width, height);
  const bData = bumpImg.data;

  for (let y = 0; y < height; y++) {
    const lat = 90 - ((y + 0.5) / height) * 180;
    const absLat = Math.abs(lat);
    const latNorm = y / height;

    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const lon = ((x + 0.5) / width) * 360 - 180;
      const lonNorm = x / width;

      const landVal = maskPixels[idx] / 255;
      const shelfVal = shelfPixels[idx] / 255;
      const deepVal = deepPixels[idx] / 255;

      // Multi-octave seamless periodic noise
      const nLow = fbmPeriodic(lonNorm, latNorm, 8, 4, 4);
      const nMid = fbmPeriodic(lonNorm, latNorm, 24, 12, 4);
      const nHigh = fbmPeriodic(lonNorm, latNorm, 72, 36, 3);
      const nRidge = 1.0 - Math.abs(nMid * 2.0 - 1.0);

      // Compute desert, rainforest, and mountain influences
      let desert = 0;
      for (let i = 0; i < DESERT_BELTS.length; i++) {
        const b = DESERT_BELTS[i];
        desert += gaussian2D(lat, lon, b[0], b[1], b[2], b[3], b[4]);
      }
      desert = Math.min(1, desert * (0.72 + 0.55 * nLow));

      let rainforest = 0;
      for (let i = 0; i < RAINFOREST_BELTS.length; i++) {
        const b = RAINFOREST_BELTS[i];
        rainforest += gaussian2D(lat, lon, b[0], b[1], b[2], b[3], b[4]);
      }
      rainforest = Math.min(1, rainforest * (0.78 + 0.45 * nLow));

      let mtn = 0;
      for (let i = 0; i < MOUNTAIN_RANGES.length; i++) {
        const m = MOUNTAIN_RANGES[i];
        mtn += gaussian2D(lat, lon, m[0], m[1], m[2], m[3], m[4]);
      }
      const elev = Math.min(1, Math.max(0, mtn * (0.58 + 0.72 * nRidge) + (nLow - 0.35) * 0.16));

      if (landVal > 0.45) {
        // -------- LAND BIOMES (calibrated satellite natural tones) --------
        // Base temperate forest / grassland
        let r = lerp(52, 86, nLow);
        let g = lerp(84, 108, nLow);
        let b = lerp(46, 56, nMid);

        // Rich subtle terrain variation
        const grassMix = smoothstep(0.32, 0.72, nMid) * (1 - desert * 0.8);
        r = lerp(r, 98, grassMix * 0.38);
        g = lerp(g, 118, grassMix * 0.32);
        b = lerp(b, 58, grassMix * 0.25);

        // Boreal / Taiga darker pine green (50°–68° N)
        const boreal = smoothstep(46, 62, lat) * (1 - smoothstep(66, 74, lat));
        r = lerp(r, 42, boreal * 0.65);
        g = lerp(g, 64, boreal * 0.58);
        b = lerp(b, 48, boreal * 0.6);

        // Tundra mossy olive-grey (62°–76°)
        const tundra = smoothstep(61, 71, absLat) * (1 - smoothstep(74, 82, absLat));
        r = lerp(r, 96, tundra * 0.68);
        g = lerp(g, 99, tundra * 0.56);
        b = lerp(b, 84, tundra * 0.55);

        // Tropical rainforest deep emerald
        r = lerp(r, 26 + nHigh * 14, rainforest * 0.88);
        g = lerp(g, 68 + nHigh * 22, rainforest * 0.88);
        b = lerp(b, 30 + nHigh * 10, rainforest * 0.82);

        // Arid deserts warm ochre / sandstone / taupe
        const sandShift = smoothstep(0.3, 0.8, nLow);
        const dr = lerp(168, 206, sandShift) + (nHigh - 0.5) * 18;
        const dg = lerp(142, 174, sandShift) + (nHigh - 0.5) * 14;
        const db = lerp(104, 126, sandShift) + (nHigh - 0.5) * 10;
        r = lerp(r, dr, desert * 0.92);
        g = lerp(g, dg, desert * 0.92);
        b = lerp(b, db, desert * 0.9);

        // Mountain rock slopes (grey-brown slate)
        const rockMix = smoothstep(0.32, 0.72, elev);
        const rr = lerp(94, 128, nHigh);
        const rg = lerp(88, 120, nHigh);
        const rb = lerp(80, 112, nHigh);
        r = lerp(r, rr, rockMix * 0.82);
        g = lerp(g, rg, rockMix * 0.82);
        b = lerp(b, rb, rockMix * 0.8);

        // Alpine snow caps on highest peaks (Himalayas, Andes, Alps, Rockies, etc.)
        const snowPeak = smoothstep(0.68, 0.92, elev + (absLat > 40 ? 0.14 : 0));
        r = lerp(r, 218, snowPeak * 0.9);
        g = lerp(g, 226, snowPeak * 0.9);
        b = lerp(b, 236, snowPeak * 0.9);

        // Polar Ice Caps (Antarctica & Greenland)
        const isGreenland = lat > 59 && lat < 84 && lon > -72 && lon < -12;
        const antarcticIce = smoothstep(-62, -68, lat);
        const greenlandIce = isGreenland ? smoothstep(59, 66, lat) * (0.65 + 0.35 * nLow) : 0;
        const highArctic = smoothstep(74, 82, lat);
        const ice = Math.min(1, Math.max(antarcticIce, greenlandIce, highArctic));
        r = lerp(r, 214 + nHigh * 22, ice * 0.94);
        g = lerp(g, 224 + nHigh * 20, ice * 0.94);
        b = lerp(b, 238 + nHigh * 16, ice * 0.94);

        // Slight coastal sandy edge blend
        const coastRim = (1 - smoothstep(0.5, 0.88, shelfVal)) * (1 - ice);
        r = lerp(r, lerp(r, 138, 0.25), coastRim * 0.25);

        // Subtle high-frequency surface micro-detail
        const micro = (nHigh - 0.5) * 16;
        aData[idx] = Math.max(0, Math.min(255, r + micro));
        aData[idx + 1] = Math.max(0, Math.min(255, g + micro));
        aData[idx + 2] = Math.max(0, Math.min(255, b + micro));
        aData[idx + 3] = 255;

        // Data map: R=0 (land), G=roughness, B=elevation
        const landRough = lerp(0.86, 0.56, ice);
        dData[idx] = 0;
        dData[idx + 1] = Math.round(landRough * 255);
        dData[idx + 2] = Math.round(elev * 255);
        dData[idx + 3] = 255;

        // Bump map
        const bumpVal = 118 + elev * 120 + (nHigh - 0.5) * 28;
        const bByte = Math.max(0, Math.min(255, Math.round(bumpVal)));
        bData[idx] = bByte;
        bData[idx + 1] = bByte;
        bData[idx + 2] = bByte;
        bData[idx + 3] = 255;
      } else {
        // -------- OCEAN BATHYMETRY (rich satellite sapphire-navy to turquoise shelves) --------
        const shallow = smoothstep(0.02, 0.58, shelfVal);
        const midShelf = smoothstep(0.0, 0.65, deepVal);

        // Abyssal ocean trench variations from smooth FBM
        const depthVar = (nLow - 0.5) * 0.3 + (nMid - 0.5) * 0.14;

        // Deep abyssal indigo-navy
        let r = lerp(4, 12, Math.max(0, midShelf + depthVar * 0.6));
        let g = lerp(18, 42, Math.max(0, midShelf + depthVar * 0.6));
        let b = lerp(44, 88, Math.max(0, midShelf + depthVar * 0.6));

        // Coastal continental shelf turquoise-cerulean glow (brightest in tropical latitudes)
        const tropBoost = 1.0 - smoothstep(15, 65, absLat) * 0.55;
        const shelfStrength = shallow * (0.55 + 0.45 * tropBoost);
        r = lerp(r, 16, shelfStrength * 0.72);
        g = lerp(g, 108, shelfStrength * 0.66);
        b = lerp(b, 142, shelfStrength * 0.72);

        // Arctic sea ice edge haze
        const polarSea = smoothstep(78, 88, absLat + (nLow - 0.5) * 8);
        r = lerp(r, 178, polarSea * 0.62);
        g = lerp(g, 198, polarSea * 0.62);
        b = lerp(b, 218, polarSea * 0.62);

        // Slight crisp dark-navy anti-aliased edge at exact coastline
        const edgeDark = (nHigh - 0.5) * 5;
        aData[idx] = Math.max(0, Math.min(255, r + edgeDark));
        aData[idx + 1] = Math.max(0, Math.min(255, g + edgeDark));
        aData[idx + 2] = Math.max(0, Math.min(255, b + edgeDark));
        aData[idx + 3] = 255;

        // Data map: R=255 (ocean), G=roughness (low = shiny), B=0
        const oceanRough = lerp(0.16, 0.52, polarSea);
        dData[idx] = Math.round((1 - polarSea * 0.6) * 255);
        dData[idx + 1] = Math.round(oceanRough * 255);
        dData[idx + 2] = 0;
        dData[idx + 3] = 255;

        // Flat water bump with subtle wave shimmer
        const wave = Math.round(80 + (nHigh - 0.5) * 8);
        bData[idx] = wave;
        bData[idx + 1] = wave;
        bData[idx + 2] = wave;
        bData[idx + 3] = 255;
      }
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  dataCtx.putImageData(dataImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);

  // Subtle coastlines crisp stroke on albedo for high-zoom clarity
  albedoCtx.save();
  albedoCtx.strokeStyle = 'rgba(130, 195, 220, 0.14)';
  albedoCtx.lineWidth = 0.8;
  albedoCtx.beginPath();
  geoPath(projection, albedoCtx)(countries);
  albedoCtx.stroke();
  albedoCtx.restore();

  // 4. Separate Country Borders + Graticule overlay texture (toggleable)
  const bordersCanvas = document.createElement('canvas');
  bordersCanvas.width = width;
  bordersCanvas.height = height;
  const brdCtx = bordersCanvas.getContext('2d');
  const brdPath = geoPath(projection, brdCtx);

  brdCtx.strokeStyle = 'rgba(170, 215, 255, 0.22)';
  brdCtx.lineWidth = 0.8;
  brdCtx.beginPath();
  brdPath(geoGraticule10());
  brdCtx.stroke();

  brdCtx.strokeStyle = 'rgba(215, 236, 255, 0.55)';
  brdCtx.lineWidth = 1.05;
  brdCtx.beginPath();
  brdPath(landBorders);
  brdCtx.stroke();

  // 5. Night-Side City Lights Canvas (warm amber-gold glowing metros + subtle sprawl)
  const lightsCanvas = document.createElement('canvas');
  lightsCanvas.width = width;
  lightsCanvas.height = height;
  const lCtx = lightsCanvas.getContext('2d');
  lCtx.fillStyle = '#000000';
  lCtx.fillRect(0, 0, width, height);

  // Render glowing city clusters clipped strictly to land pixels via additive stamping
  lCtx.globalCompositeOperation = 'lighter';
  const rng = (() => {
    let s = 42197;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967295;
    };
  })();

  for (const [lat, lon, intensity, spread] of CITY_CLUSTERS) {
    const pt = projection([lon, lat]);
    if (!pt) continue;
    const px = pt[0];
    const py = pt[1];
    const radiusPx = (spread / 360) * width * 1.45;

    // Core metropolitan glow
    const grad = lCtx.createRadialGradient(px, py, 0, px, py, radiusPx);
    grad.addColorStop(0, `rgba(255, 224, 152, ${Math.min(1, intensity * 0.92)})`);
    grad.addColorStop(0.22, `rgba(255, 178, 86, ${intensity * 0.55})`);
    grad.addColorStop(0.55, `rgba(220, 120, 42, ${intensity * 0.16})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lCtx.fillStyle = grad;
    lCtx.beginPath();
    lCtx.arc(px, py, radiusPx, 0, Math.PI * 2);
    lCtx.fill();

    // Satellite towns & arterial light filaments around each metro
    const count = Math.round(14 + intensity * 26);
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = Math.pow(rng(), 1.35) * radiusPx * 2.1;
      const sx = px + Math.cos(ang) * dist;
      const sy = py + Math.sin(ang) * dist * 0.85;
      const sr = 0.65 + rng() * 1.65;
      const sa = (0.28 + rng() * 0.65) * intensity * (1 - dist / (radiusPx * 2.6));
      if (sa <= 0.02) continue;
      lCtx.fillStyle = `rgba(255, ${Math.round(180 + rng() * 55)}, ${Math.round(92 + rng() * 68)}, ${sa})`;
      lCtx.beginPath();
      lCtx.arc(sx, sy, sr, 0, Math.PI * 2);
      lCtx.fill();
    }
  }
  lCtx.globalCompositeOperation = 'source-over';

  // Mask city lights strictly onto land so lights don't spill into open ocean
  const lightImg = lCtx.getImageData(0, 0, width, height);
  const ltData = lightImg.data;
  for (let i = 0; i < ltData.length; i += 4) {
    const land = maskPixels[i] / 255;
    if (land < 0.3) {
      ltData[i] = Math.round(ltData[i] * 0.08);
      ltData[i + 1] = Math.round(ltData[i + 1] * 0.08);
      ltData[i + 2] = Math.round(ltData[i + 2] * 0.08);
    }
  }
  lCtx.putImageData(lightImg, 0, 0);

  const makeTex = (canvas, isSRGB = false) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    albedoMap: makeTex(albedoCanvas, true),
    dataMap: makeTex(dataCanvas, false),
    bumpMap: makeTex(bumpCanvas, false),
    nightLightsMap: makeTex(lightsCanvas, true),
    bordersMap: makeTex(bordersCanvas, true),
  };
}
