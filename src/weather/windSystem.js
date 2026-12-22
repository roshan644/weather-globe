import * as THREE from 'three';
import { GLOBE_RADIUS, latLonToVector3 } from '../earth/geoUtils.js';

/**
 * Swirling Global Wind Current System:
 * Renders hundreds of curved 3D streamline ribbons driven by realistic planetary circulation:
 *   - Polar easterlies (>60°)
 *   - Mid-latitude westerlies & Rossby wave jet streams (30°–60°)
 *   - Tropical trade winds (0°–30°)
 *   - Dynamic Coriolis cyclonic vortex centered on the active storm/region
 * Animated via custom GLSL shader as glowing comet-like flow streaks colored by speed.
 */
export function createWindSystem(scene) {
  const group = new THREE.Group();
  group.name = 'wind_system';
  scene.add(group);

  const STREAM_COUNT = 240;
  const SEGMENTS_PER_STREAM = 26;
  const ALT_BASE = GLOBE_RADIUS * 1.032;

  // Deterministic PRNG so streamlines distribute evenly across the globe
  let seed = 77341;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967295;
  };

  // Sample realistic planetary wind velocity vector (dLon, dLat) in degrees/step
  function sampleWindField(lat, lon, stormLat, stormLon, stormStrength) {
    const absLat = Math.abs(lat);
    const latRad = (lat * Math.PI) / 180;
    const lonRad = (lon * Math.PI) / 180;

    let u = 0; // zonal (eastward positive)
    let v = 0; // meridional (northward positive)

    if (absLat < 30) {
      // Northeast / Southeast Trade Winds converging toward ITCZ
      const trade = Math.sin((absLat / 30) * Math.PI);
      u = -1.15 - 0.45 * trade;
      v = -Math.sign(lat) * 0.28 * trade;
    } else if (absLat < 62) {
      // Prevailing Westerlies + Rossby wave jet stream
      const jet = Math.sin(((absLat - 30) / 32) * Math.PI);
      u = 1.25 + 1.15 * jet;
      v = 0.58 * Math.sin(lonRad * 4.0 + Math.sign(lat) * 1.1) * jet;
    } else {
      // Polar Easterlies
      u = -0.85 * Math.cos(((absLat - 62) / 28) * Math.PI * 0.5);
      v = 0.16 * Math.sin(lonRad * 3.0);
    }

    // Subtle planetary eddy turbulence
    u += 0.22 * Math.sin(latRad * 6.0 + lonRad * 3.0);
    v += 0.18 * Math.cos(lonRad * 5.0 - latRad * 4.0);

    // Dynamic cyclonic vortex around active region (Coriolis: CCW in NH, CW in SH)
    let dLon = ((lon - stormLon + 540) % 360) - 180;
    const dLat = lat - stormLat;
    const dist = Math.hypot(dLon * Math.cos(latRad * 0.8), dLat);
    if (dist < 28 && dist > 0.8) {
      const influence = Math.exp(-(dist * dist) / 210) * stormStrength;
      const hemi = stormLat >= 0 ? 1 : -1;
      const tx = -dLat * hemi;
      const ty = dLon * hemi;
      const tLen = Math.hypot(tx, ty) || 1;
      // Tangential swirl + slight inward spiral convergence
      u += ((tx / tLen) * 2.2 - (dLon / dist) * 0.52) * influence;
      v += ((ty / tLen) * 2.2 - (dLat / dist) * 0.52) * influence;
    }

    const speed = Math.hypot(u, v);
    return { u, v, speed };
  }

  let vertexCount = STREAM_COUNT * (SEGMENTS_PER_STREAM - 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const progressAttr = new Float32Array(vertexCount); // 0..1 along ribbon
  const seedAttr = new Float32Array(vertexCount);
  const speedAttr = new Float32Array(vertexCount);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aProgress', new THREE.BufferAttribute(progressAttr, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seedAttr, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speedAttr, 1));

  // Pre-seed starting coordinates: mix of global distribution + concentrated regional swirls
  const streamSeeds = [];
  for (let i = 0; i < STREAM_COUNT; i++) {
    const isRegional = i < 44;
    streamSeeds.push({
      isRegional,
      lat: (Math.asin(2 * rand() - 1) * 180) / Math.PI * 0.92,
      lon: rand() * 360 - 180,
      altOffset: rand() * 0.036,
      phase: rand(),
      rAngle: rand() * Math.PI * 2,
      rDist: 3 + rand() * 19,
    });
  }

  function rebuildStreams(stormLat, stormLon, stormStrength) {
    let ptr = 0;
    let sPtr = 0;

    for (let i = 0; i < STREAM_COUNT; i++) {
      const s = streamSeeds[i];
      let lat = s.isRegional ? Math.max(-80, Math.min(80, stormLat + Math.sin(s.rAngle) * s.rDist)) : s.lat;
      let lon = s.isRegional ? stormLon + Math.cos(s.rAngle) * s.rDist : s.lon;
      const alt = ALT_BASE + (s.isRegional ? 0.012 + s.altOffset * 0.7 : s.altOffset);

      const pts = [];
      const spds = [];
      for (let k = 0; k < SEGMENTS_PER_STREAM; k++) {
        pts.push(latLonToVector3(lat, lon, alt));
        const w = sampleWindField(lat, lon, stormLat, stormLon, stormStrength);
        spds.push(w.speed);

        const stepSize = s.isRegional ? 0.95 : 1.55;
        lat = Math.max(-82, Math.min(82, lat + w.v * stepSize * 0.65));
        lon = ((lon + w.u * stepSize + 540) % 360) - 180;
      }

      for (let k = 0; k < SEGMENTS_PER_STREAM - 1; k++) {
        const p0 = pts[k];
        const p1 = pts[k + 1];
        const t0 = k / (SEGMENTS_PER_STREAM - 1);
        const t1 = (k + 1) / (SEGMENTS_PER_STREAM - 1);

        positions[ptr] = p0.x;
        positions[ptr + 1] = p0.y;
        positions[ptr + 2] = p0.z;
        positions[ptr + 3] = p1.x;
        positions[ptr + 4] = p1.y;
        positions[ptr + 5] = p1.z;
        ptr += 6;

        progressAttr[sPtr] = t0;
        progressAttr[sPtr + 1] = t1;
        seedAttr[sPtr] = s.phase;
        seedAttr[sPtr + 1] = s.phase;
        speedAttr[sPtr] = Math.min(1, spds[k] / 2.8);
        speedAttr[sPtr + 1] = Math.min(1, spds[k + 1] / 2.8);
        sPtr += 2;
      }
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.aProgress.needsUpdate = true;
    geo.attributes.aSeed.needsUpdate = true;
    geo.attributes.aSpeed.needsUpdate = true;
  }

  const windMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSpeedMult: { value: 1.0 },
      uOpacity: { value: 0.72 },
      uCalmColor: { value: new THREE.Color(0.28, 0.78, 0.94) },
      uMidColor: { value: new THREE.Color(0.64, 0.92, 1.0) },
      uGaleColor: { value: new THREE.Color(1.0, 0.72, 0.42) },
    },
    vertexShader: /* glsl */ `
      attribute float aProgress;
      attribute float aSeed;
      attribute float aSpeed;
      varying float vProgress;
      varying float vSeed;
      varying float vSpeed;
      void main() {
        vProgress = aProgress;
        vSeed = aSeed;
        vSpeed = aSpeed;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeedMult;
      uniform float uOpacity;
      uniform vec3 uCalmColor;
      uniform vec3 uMidColor;
      uniform vec3 uGaleColor;
      varying float vProgress;
      varying float vSeed;
      varying float vSpeed;
      void main() {
        // Animated comet head flowing forward along the streamline with long fading wake
        float rate = (0.34 + vSpeed * 0.42) * uSpeedMult;
        float head = fract(uTime * rate + vSeed);
        float dist = fract(head - vProgress);

        float trail = smoothstep(0.68, 0.0, dist);
        float core = smoothstep(0.06, 0.0, dist);
        // Smooth taper at physical ends of each streamline
        float endFade = sin(vProgress * 3.14159265);
        float alpha = (trail * 0.68 + core * 0.52) * endFade * uOpacity * (0.45 + 0.55 * vSpeed);
        if (alpha < 0.015) discard;

        vec3 col = mix(uCalmColor, uMidColor, smoothstep(0.15, 0.62, vSpeed));
        col = mix(col, uGaleColor, smoothstep(0.62, 0.96, vSpeed));
        col = mix(col, vec3(1.0), core * 0.45);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const windLines = new THREE.LineSegments(geo, windMat);
  windLines.frustumCulled = false;
  group.add(windLines);

  let lastLat = 999;
  let lastLon = 999;
  let lastStrength = -1;

  function update(elapsed, state) {
    group.visible = state.layers.wind;
    if (!group.visible) return;

    const windNorm = Math.max(0.15, Math.min(2.6, (state.windSpeedKmh || 20) / 28));
    const stormStrength = state.condition === 'wind' ? 1.55 : state.condition === 'thunderstorm' ? 1.25 : 0.7;

    if (
      Math.abs(state.lat - lastLat) > 0.6 ||
      Math.abs(state.lon - lastLon) > 0.6 ||
      Math.abs(stormStrength - lastStrength) > 0.1
    ) {
      rebuildStreams(state.lat, state.lon, stormStrength);
      lastLat = state.lat;
      lastLon = state.lon;
      lastStrength = stormStrength;
    }

    windMat.uniforms.uTime.value = elapsed;
    windMat.uniforms.uSpeedMult.value = windNorm;
    windMat.uniforms.uOpacity.value = Math.min(0.92, 0.36 + windNorm * 0.28);
  }

  return { group, update };
}
