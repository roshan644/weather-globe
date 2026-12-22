/* Geographic coordinate utilities aligned with Three.js SphereGeometry UV layout */

export const GLOBE_RADIUS = 2.0;

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Convert (latitude, longitude) in degrees to Cartesian (x, y, z) on a sphere of given radius.
 * Matches SphereGeometry(R) with d3.geoEquirectangular() textures where:
 *   u = (lon + 180) / 360, v = (lat + 90) / 180
 */
export function latLonToVector3(lat, lon, radius = GLOBE_RADIUS, target = null) {
  const latRad = lat * DEG2RAD;
  const lonRad = lon * DEG2RAD;
  const cosLat = Math.cos(latRad);
  const x = radius * Math.cos(lonRad) * cosLat;
  const y = radius * Math.sin(latRad);
  const z = -radius * Math.sin(lonRad) * cosLat;

  if (target) {
    target.set(x, y, z);
    return target;
  }
  return { x, y, z };
}

/**
 * Inverse mapping from a 3D point on/around the globe to (lat, lon) in degrees.
 */
export function vector3ToLatLon(vec) {
  const len = Math.hypot(vec.x, vec.y, vec.z) || 1;
  const nx = vec.x / len;
  const ny = Math.max(-1, Math.min(1, vec.y / len));
  const nz = vec.z / len;
  const lat = Math.asin(ny) * RAD2DEG;
  const lon = Math.atan2(-nz, nx) * RAD2DEG;
  return { lat, lon };
}

/**
 * Build an orthonormal local tangent frame at (lat, lon):
 *   up: outward radial normal
 *   east: local east unit vector
 *   north: local north unit vector
 */
export function getLocalBasis(lat, lon) {
  const latRad = lat * DEG2RAD;
  const lonRad = lon * DEG2RAD;
  const cosLat = Math.cos(latRad);
  const sinLat = Math.sin(latRad);
  const cosLon = Math.cos(lonRad);
  const sinLon = Math.sin(lonRad);

  const up = {
    x: cosLon * cosLat,
    y: sinLat,
    z: -sinLon * cosLat,
  };
  const east = {
    x: -sinLon,
    y: 0,
    z: -cosLon,
  };
  const north = {
    x: -cosLon * sinLat,
    y: cosLat,
    z: sinLon * sinLat,
  };

  return { up, east, north };
}

/**
 * Format coordinates cleanly, e.g. "35.68° N, 139.69° E"
 */
export function formatCoords(lat, lon) {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}° ${ns}, ${Math.abs(lon).toFixed(2)}° ${ew}`;
}

/**
 * Compute solar subsolar point (lat, lon) for a given UTC hour (0..24) and day of year (1..365).
 * Default dayOfYear = 356 (December 22 winter solstice).
 */
export function getSunDirection(utcHours, dayOfYear = 356) {
  // Solar declination angle in degrees (approx. -23.44° at Dec solstice, +23.44° at Jun solstice)
  const declDeg = 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));
  // At 12:00 UTC, Sun is near 0° longitude; moves west 15° per hour
  const subsolarLon = ((12 - utcHours) * 15 + 540) % 360 - 180;
  return {
    declDeg,
    subsolarLon,
    dir: latLonToVector3(declDeg, subsolarLon, 1.0),
  };
}

/**
 * Compute local solar elevation cosine dot(surfaceNormal, sunDir) at a given (lat, lon).
 */
export function getLocalSolarElevation(lat, lon, utcHours, dayOfYear = 356) {
  const n = latLonToVector3(lat, lon, 1.0);
  const { dir } = getSunDirection(utcHours, dayOfYear);
  return n.x * dir.x + n.y * dir.y + n.z * dir.z;
}

/**
 * Compute approximate local clock hour from UTC hour and longitude.
 */
export function getLocalHour(utcHours, lon) {
  const offset = lon / 15;
  return ((utcHours + offset) % 24 + 24) % 24;
}

export function formatTimeHHMM(hours) {
  const wrapped = ((hours % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
