import * as THREE from 'three';

const skyVertexShader = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFragmentShader = /* glsl */ `
  uniform vec3 uLocalUp;
  uniform vec3 uSunDir;
  uniform float uSkyBlend;       // 0.0 in orbital space, 1.0 in Focus/surface view
  uniform float uSolarElev;      // local solar cosine (-1..+1)
  uniform float uCloudCover;     // 0..1
  uniform float uStormFactor;    // 0..1 (rain/storm darkening)
  uniform float uSnowFactor;     // 0..1 (arctic bright overcast)
  uniform float uWindFactor;     // 0..1 (fast streaking cirrus)
  uniform float uLightningFlash; // 0..1
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    if (uSkyBlend < 0.005) discard;

    vec3 dir = normalize(vWorldDir);
    vec3 up = normalize(uLocalUp);
    vec3 sun = normalize(uSunDir);

    // Horizon elevation relative to active location's surface normal (-1..1)
    float elev = dot(dir, up);
    float h = clamp(elev * 1.15 + 0.14, 0.0, 1.0);

    // Time-of-day factors
    float dayT = smoothstep(-0.18, 0.34, uSolarElev);
    float sunsetT = exp(-pow((uSolarElev + 0.02) / 0.22, 2.0));
    float nightT = 1.0 - smoothstep(-0.22, 0.06, uSolarElev);

    // Base clear sky gradient: zenith -> mid-sky -> horizon
    vec3 dayZenith = vec3(0.09, 0.34, 0.72);
    vec3 dayMid = vec3(0.28, 0.60, 0.90);
    vec3 dayHorizon = vec3(0.66, 0.82, 0.95);

    vec3 duskZenith = vec3(0.08, 0.12, 0.28);
    vec3 duskMid = vec3(0.42, 0.26, 0.38);
    vec3 duskHorizon = vec3(0.96, 0.48, 0.24);

    vec3 nightZenith = vec3(0.015, 0.032, 0.075);
    vec3 nightMid = vec3(0.03, 0.065, 0.14);
    vec3 nightHorizon = vec3(0.07, 0.13, 0.24);

    vec3 zenith = mix(nightZenith, dayZenith, dayT);
    vec3 midCol = mix(nightMid, dayMid, dayT);
    vec3 horizon = mix(nightHorizon, dayHorizon, dayT);

    zenith = mix(zenith, duskZenith, sunsetT * 0.62);
    midCol = mix(midCol, duskMid, sunsetT * 0.68);
    horizon = mix(horizon, duskHorizon, sunsetT * 0.82);

    // Weather-driven atmospheric mood shift (storm slate / snow arctic haze)
    vec3 stormZenith = vec3(0.06, 0.10, 0.16);
    vec3 stormHorizon = vec3(0.20, 0.26, 0.34);
    zenith = mix(zenith, mix(stormZenith, vec3(0.16, 0.22, 0.30), dayT), uStormFactor * 0.78);
    midCol = mix(midCol, mix(vec3(0.10, 0.15, 0.22), vec3(0.28, 0.35, 0.44), dayT), uStormFactor * 0.72);
    horizon = mix(horizon, mix(stormHorizon, vec3(0.40, 0.48, 0.56), dayT), uStormFactor * 0.68);

    vec3 snowZenith = mix(vec3(0.12, 0.18, 0.28), vec3(0.56, 0.68, 0.80), dayT);
    vec3 snowHorizon = mix(vec3(0.20, 0.28, 0.38), vec3(0.84, 0.90, 0.96), dayT);
    zenith = mix(zenith, snowZenith, uSnowFactor * 0.78);
    midCol = mix(midCol, mix(snowZenith, snowHorizon, 0.55), uSnowFactor * 0.78);
    horizon = mix(horizon, snowHorizon, uSnowFactor * 0.82);

    // Smooth vertical sky dome gradient
    vec3 sky = mix(horizon, midCol, smoothstep(0.0, 0.42, h));
    sky = mix(sky, zenith, smoothstep(0.32, 0.95, h));

    // Mie forward scattering solar glow & crisp sun disc (when not heavily overcast)
    float sunDot = max(dot(dir, sun), 0.0);
    float clearVis = 1.0 - smoothstep(0.35, 0.95, uCloudCover) * 0.78;
    vec3 sunTint = mix(vec3(1.0, 0.94, 0.82), vec3(1.0, 0.54, 0.24), sunsetT);
    float sunHalo = pow(sunDot, 12.0) * 0.38 + pow(sunDot, 140.0) * 0.95;
    sky += sunTint * sunHalo * clearVis * (0.18 + 0.82 * max(dayT, sunsetT * 0.85));

    // Overhead animated drifting volumetric sky clouds (projected onto tangent dome)
    if (h > 0.05) {
      vec3 refA = abs(up.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      vec3 t1 = normalize(cross(refA, up));
      vec3 t2 = normalize(cross(up, t1));
      float projScale = 1.0 / (max(0.18, elev + 0.28));
      vec2 cloudUv = vec2(dot(dir, t1), dot(dir, t2)) * projScale * (1.25 - 0.35 * uWindFactor);
      float driftSpd = 0.028 + uWindFactor * 0.095 + uStormFactor * 0.04;
      vec2 warp = vec2(
        fbm2(cloudUv * 1.4 + vec2(uTime * driftSpd * 0.6, 0.0)),
        fbm2(cloudUv * 1.4 + vec2(3.1, -uTime * driftSpd * 0.5))
      );
      float cn = fbm2(cloudUv * 2.2 + warp * 0.95 + vec2(uTime * driftSpd, uTime * driftSpd * 0.22));
      float cThresh = mix(0.74, 0.26, clamp(uCloudCover, 0.0, 1.0));
      float cloudAlpha = smoothstep(cThresh, cThresh + 0.28, cn) * smoothstep(0.05, 0.32, h);

      vec3 cloudBright = mix(vec3(0.22, 0.28, 0.38), vec3(0.95, 0.97, 1.0), dayT);
      cloudBright = mix(cloudBright, vec3(1.0, 0.66, 0.44), sunsetT * 0.65);
      vec3 cloudDark = mix(vec3(0.08, 0.11, 0.18), vec3(0.42, 0.48, 0.58), dayT);
      vec3 cloudCol = mix(cloudBright, cloudDark, clamp(uStormFactor * 0.85, 0.0, 0.85));
      // Warm backlit cloud rim near sun
      cloudCol += sunTint * pow(sunDot, 4.0) * 0.35 * (1.0 - uStormFactor * 0.5);
      sky = mix(sky, cloudCol, cloudAlpha * 0.82);
    }

    // Whole-sky lightning flash illumination during thunderstorms
    sky += vec3(0.68, 0.82, 1.0) * uLightningFlash * (0.42 + 0.35 * (1.0 - h));

    // Gently lower sky opacity at clear night so real twinkling 3D stars shine through!
    float finalAlpha = uSkyBlend * mix(0.88, 0.52, nightT * (1.0 - uCloudCover * 0.7));
    gl_FragColor = vec4(sky, clamp(finalAlpha, 0.0, 0.96));
  }
`;

/**
 * Dynamic weather- & time-reactive Sky Dome that smoothly fades in as the user
 * enters Focus view or zooms close to a region, keeping pure outer space in orbital view.
 */
export function createSkyDome(scene) {
  const uniforms = {
    uLocalUp: { value: new THREE.Vector3(0, 1, 0) },
    uSunDir: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
    uSkyBlend: { value: 0.0 },
    uSolarElev: { value: 0.3 },
    uCloudCover: { value: 0.5 },
    uStormFactor: { value: 0.0 },
    uSnowFactor: { value: 0.0 },
    uWindFactor: { value: 0.2 },
    uLightningFlash: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const geo = new THREE.SphereGeometry(75, 48, 32);
  const mat = new THREE.ShaderMaterial({
    vertexShader: skyVertexShader,
    fragmentShader: skyFragmentShader,
    uniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'dynamic_sky_dome';
  mesh.renderOrder = -1;
  scene.add(mesh);

  let currentBlend = 0.0;

  function update(dt, elapsed, camera, state, sunDirVec, localUpVec, solarElevCos, lightningFlash) {
    // Keep sky dome centered on camera so it is infinitely distant with zero clipping
    mesh.position.copy(camera.position);

    // Blend in smoothly whenever camera enters Focus mode or zooms close to the globe surface
    const distFromCenter = camera.position.length();
    const distFade = 1.0 - THREE.MathUtils.smoothstep(distFromCenter, 2.35, 3.65);
    const targetBlend = state.cameraMode === 'focus' ? 0.96 : distFade * 0.88;
    currentBlend = THREE.MathUtils.lerp(currentBlend, targetBlend, Math.min(1, dt * 3.8));

    mesh.visible = currentBlend > 0.008;
    if (!mesh.visible) return;

    uniforms.uSkyBlend.value = currentBlend;
    uniforms.uLocalUp.value.copy(localUpVec).normalize();
    uniforms.uSunDir.value.copy(sunDirVec).normalize();
    uniforms.uSolarElev.value = solarElevCos;
    uniforms.uCloudCover.value = state.cloudCover;
    uniforms.uStormFactor.value =
      state.condition === 'thunderstorm' ? 1.0 : state.condition === 'rain' ? Math.max(0.55, state.rainIntensity) : state.rainIntensity * 0.65;
    uniforms.uSnowFactor.value =
      state.condition === 'snow' ? 0.85 : Math.min(0.85, state.snowIntensity);
    uniforms.uWindFactor.value = Math.min(1.0, (state.windSpeedKmh || 16) / 80);
    uniforms.uLightningFlash.value = lightningFlash || 0;
    uniforms.uTime.value = elapsed;
  }

  return { mesh, uniforms, update };
}
