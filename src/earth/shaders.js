/* Custom GLSL shaders for hyper-realistic Earth, clouds, atmosphere, stars, and sun corona */

// Shared compact 3D value noise / FBM evaluated on unit sphere normal (zero seams, zero polar pinching)
const NOISE_3D_GLSL = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);

  return mix(nxy0, nxy1, f.z);
}

float fbm3(vec3 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    value += amp * noise3(p);
    p = p * 2.04 + vec3(1.7, 9.2, 4.3);
    amp *= 0.5;
  }
  return value;
}

float evalCloudDensity(vec3 n, float time, float coverage, vec3 stormDir, float stormStrength) {
  // Subtle differential zonal drift (equatorial trade winds move west, mid-lat westerlies move east)
  float lat = n.y;
  float driftAngle = time * (0.012 + 0.018 * (1.0 - smoothstep(0.0, 0.45, abs(lat))) - 0.025 * smoothstep(0.35, 0.85, abs(lat)));
  float c = cos(driftAngle);
  float s = sin(driftAngle);
  vec3 rn = vec3(c * n.x - s * n.z, n.y, s * n.x + c * n.z);

  // Domain warp for authentic swirling synoptic cloud filaments
  vec3 q = vec3(
    fbm3(rn * 2.7 + vec3(0.0, 0.0, time * 0.015)),
    fbm3(rn * 2.7 + vec3(5.2, 1.3, -time * 0.012)),
    fbm3(rn * 2.7 + vec3(-2.4, 4.1, time * 0.01))
  );
  float base = fbm3(rn * 3.8 + q * 1.45);

  // ITCZ equatorial convective cloud belt + mid-latitude storm tracks
  float itcz = exp(-pow(abs(lat) / 0.14, 2.0)) * 0.16;
  float stormTrack = exp(-pow((abs(lat) - 0.68) / 0.18, 2.0)) * 0.14;
  float density = base + itcz + stormTrack;

  // Localized storm / cyclone spiral swirl centered on active weather region
  float dRegion = distance(normalize(n), normalize(stormDir));
  float regionMask = exp(-dRegion * dRegion * 14.0);
  if (stormStrength > 0.01 && regionMask > 0.01) {
    float swirl = exp(-dRegion * 3.8) * 3.2;
    float cs = cos(swirl + time * 0.35);
    float sn = sin(swirl + time * 0.35);
    // Approximate local twist around storm axis
    vec3 rel = n - stormDir * dot(n, stormDir);
    vec3 upRef = abs(stormDir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 t1 = normalize(cross(upRef, stormDir));
    vec3 t2 = normalize(cross(stormDir, t1));
    float u = dot(rel, t1);
    float v = dot(rel, t2);
    vec3 twisted = stormDir * dot(n, stormDir) + (u * cs - v * sn) * t1 + (u * sn + v * cs) * t2;
    float spiralNoise = fbm3(twisted * 6.5 + vec3(time * 0.06, 0.0, -time * 0.05));
    float eyeWall = smoothstep(0.025, 0.11, dRegion) * (1.0 - smoothstep(0.14, 0.42, dRegion));
    density += regionMask * stormStrength * (0.28 + 0.36 * spiralNoise + 0.25 * eyeWall);
  }

  float thresh = mix(0.76, 0.28, clamp(coverage, 0.0, 1.0));
  return smoothstep(thresh, thresh + 0.28, density);
}
`;

export const earthVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vLocalNormal = normalize(position);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const earthFragmentShader = /* glsl */ `
  uniform sampler2D uAlbedo;
  uniform sampler2D uData;
  uniform sampler2D uBump;
  uniform sampler2D uNightLights;
  uniform sampler2D uBorders;

  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbientColor;
  uniform vec3 uWeatherTint;
  uniform float uTime;
  uniform float uCloudCoverage;
  uniform float uSnowAccum;
  uniform float uRainWetness;
  uniform float uLightningFlash;
  uniform float uShowCityLights;
  uniform float uShowBorders;
  uniform vec3 uFocusDir;
  uniform float uFocusRadius;
  uniform float uFocusStormStrength;

  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;

  ${NOISE_3D_GLSL}

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(L + V);

    vec3 albedo = texture2D(uAlbedo, vUv).rgb;
    vec3 data = texture2D(uData, vUv).rgb;
    float isOcean = data.r;
    float baseRough = data.g;
    float elev = data.b;

    // Estimate micro bump gradient in tangent space for raking sunlight relief
    float texelX = 1.0 / 2048.0;
    float texelY = 1.0 / 1024.0;
    float bC = texture2D(uBump, vUv).r;
    float bR = texture2D(uBump, vUv + vec2(texelX * 1.4, 0.0)).r;
    float bU = texture2D(uBump, vUv + vec2(0.0, texelY * 1.4)).r;

    vec3 refUp = abs(N.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 T = normalize(cross(refUp, N));
    vec3 B = normalize(cross(N, T));
    vec3 Nb = normalize(N + T * (bC - bR) * 2.2 * (1.0 - isOcean) + B * (bC - bU) * 2.2 * (1.0 - isOcean));

    // Focus region falloff for localized weather reactivity (snow accumulation, rain wetness, lightning)
    float dFocus = distance(normalize(vLocalNormal), normalize(uFocusDir));
    float localMask = exp(-(dFocus * dFocus) / max(0.004, uFocusRadius * uFocusRadius));

    // -------- 1. Rain Wetness (darkens soil/foliage and adds wet specular sheen) --------
    float wetness = clamp(uRainWetness * (localMask * 0.95 + 0.14), 0.0, 1.0) * (1.0 - isOcean);
    albedo *= mix(1.0, 0.66, wetness * 0.72);
    float roughness = mix(baseRough, 0.24, wetness * 0.85);

    // -------- 2. Progressive Snow Accumulation Blanket --------
    float snowGrain = fbm3(vLocalNormal * 26.0);
    float macroSnow = fbm3(vLocalNormal * 7.5 + vec3(2.1, -1.3, 4.7));
    float edgeWarp = fbm3(vLocalNormal * 13.0 + vec3(-4.2, 3.1, 1.8));
    float latSnowBias = smoothstep(0.44, 0.90, abs(vLocalNormal.y));
    float warpedFocus = exp(-pow(dFocus / max(0.08, uFocusRadius * (0.9 + edgeWarp * 0.75)), 2.2));
    float regionalSnow = uSnowAccum * (warpedFocus * 0.95 + latSnowBias * 0.56 + elev * 0.42);
    float snowMask = smoothstep(0.28, 0.78, regionalSnow + (macroSnow - 0.42) * 0.58 + (snowGrain - 0.5) * 0.28);
    // Stick cleanly to land and high-latitude frozen seas
    snowMask *= mix(1.0, smoothstep(0.75, 0.92, abs(vLocalNormal.y)) * 0.55, isOcean);
    vec3 snowColor = mix(vec3(0.76, 0.84, 0.94), vec3(0.94, 0.97, 1.0), snowGrain * 0.7 + 0.3);
    albedo = mix(albedo, snowColor, clamp(snowMask, 0.0, 0.86));
    roughness = mix(roughness, 0.62, snowMask * 0.65);

    // -------- 3. Cloud shadow projection onto the surface --------
    vec3 shadowSampleDir = normalize(vLocalNormal + L * 0.025);
    float cloudShadow = evalCloudDensity(shadowSampleDir, uTime, uCloudCoverage, uFocusDir, uFocusStormStrength);
    float shadowFactor = 1.0 - cloudShadow * 0.42;

    // -------- 4. Solar Lighting & Rayleigh Terminator --------
    float ndl = dot(Nb, L);
    float ndlSmooth = dot(N, L);
    float dayMask = smoothstep(-0.14, 0.22, ndlSmooth);
    float diffuse = max(ndl, 0.0);

    // Warm golden-amber sunset/sunrise Rayleigh scattering right on the solar terminator
    float terminator = exp(-pow((ndlSmooth + 0.015) / 0.13, 2.0));
    vec3 sunsetTint = vec3(1.0, 0.46, 0.20);
    vec3 directLight = mix(uSunColor, sunsetTint, terminator * 0.55) * diffuse * shadowFactor * 1.35;

    // Cool night-side moonlight/airglow fill so continents remain delicately readable in dark
    vec3 ambient = uAmbientColor * mix(0.20, 0.42, dayMask) * mix(1.0, 0.78, cloudShadow * 0.5);

    // Localized thunderstorm lightning bounce lighting on surface & wet ground
    float lightningLocal = uLightningFlash * localMask * (0.45 + 0.55 * (1.0 - cloudShadow * 0.3));
    vec3 lightningLight = vec3(0.68, 0.82, 1.0) * lightningLocal * 1.35;

    // Ocean sun glint & Fresnel specular reflection
    float ndv = max(dot(N, V), 0.0);
    float fresnel = pow(1.0 - ndv, 4.0);
    float specPower = mix(96.0, 14.0, roughness);
    float specAmt = pow(max(dot(Nb, H), 0.0), specPower);
    float oceanSpec = specAmt * mix(0.08, 0.85, isOcean) * (1.0 - cloudShadow * 0.78) * dayMask;
    float wetSpec = specAmt * wetness * 0.32 * dayMask;
    float snowSparkle = pow(max(dot(Nb, H), 0.0), 42.0) * snowMask * 0.22 * (0.4 + snowGrain) * dayMask;
    vec3 specColor = uSunColor * (oceanSpec + wetSpec) + vec3(0.92, 0.96, 1.0) * snowSparkle;

    // Subtle atmospheric Rayleigh rim haze curving over the limb
    vec3 limbColor = mix(vec3(0.20, 0.52, 0.98), vec3(1.0, 0.50, 0.24), terminator * 0.48);
    limbColor = mix(limbColor, uWeatherTint, 0.25);
    vec3 rimGlow = limbColor * fresnel * (0.14 + 0.42 * dayMask + 0.28 * terminator);

    // -------- 5. Night-Side City Lights --------
    vec3 lightsTex = texture2D(uNightLights, vUv).rgb;
    float nightMask = smoothstep(0.08, -0.22, ndlSmooth);
    float twinkle = 0.93 + 0.07 * sin(uTime * 2.2 + vLocalNormal.x * 47.0 + vLocalNormal.z * 31.0);
    float lightAtten = (1.0 - cloudShadow * 0.55) * (1.0 - snowMask * 0.25);
    vec3 nightLights = lightsTex * vec3(1.05, 0.86, 0.62) * nightMask * uShowCityLights * twinkle * lightAtten * 1.45;

    // Composite
    vec3 lit = albedo * (ambient + directLight + lightningLight) + specColor + rimGlow + nightLights;

    // Subtle country borders / graticule overlay when enabled
    if (uShowBorders > 0.01) {
      vec4 brd = texture2D(uBorders, vUv);
      float brdVis = mix(0.32, 0.72, dayMask);
      lit = mix(lit, mix(lit + vec3(0.30, 0.56, 0.82), brd.rgb, 0.55), brd.a * uShowBorders * brdVis);
    }

    // Gentle weather-driven atmospheric mood tint
    lit = mix(lit, lit * uWeatherTint, 0.14);

    // Subtle tone compression for highlights without washing out colors
    lit = lit / (vec3(1.0) + lit * 0.12);

    gl_FragColor = vec4(lit, 1.0);
  }
`;

export const cloudVertexShader = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;

  void main() {
    vLocalNormal = normalize(position);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const cloudFragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uCloudTint;
  uniform float uTime;
  uniform float uCoverage;
  uniform float uOpacity;
  uniform vec3 uFocusDir;
  uniform float uFocusStormStrength;
  uniform float uLightningFlash;

  varying vec3 vNormalWorld;
  varying vec3 vLocalNormal;
  varying vec3 vWorldPos;

  ${NOISE_3D_GLSL}

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    float density = evalCloudDensity(vLocalNormal, uTime, uCoverage, uFocusDir, uFocusStormStrength);
    if (density < 0.02) discard;

    float dFocus = distance(normalize(vLocalNormal), normalize(uFocusDir));
    float localStormMask = exp(-dFocus * dFocus * 12.0) * uFocusStormStrength;

    // Self-shadowing approximation by sampling slightly toward the sun
    float ahead = evalCloudDensity(normalize(vLocalNormal + L * 0.032), uTime, uCoverage, uFocusDir, uFocusStormStrength);
    float selfShade = mix(1.0, 0.48, clamp(ahead - density * 0.2, 0.0, 1.0));

    float ndl = dot(N, L);
    float dayMask = smoothstep(-0.18, 0.26, ndl);
    float terminator = exp(-pow((ndl + 0.02) / 0.16, 2.0));

    // Storm clouds darken into dramatic blue-slate anvils
    vec3 baseWhite = mix(vec3(0.95, 0.97, 1.0), vec3(0.46, 0.52, 0.62), clamp(localStormMask * 0.85, 0.0, 0.82));
    vec3 sunLit = mix(uSunColor, vec3(1.0, 0.52, 0.28), terminator * 0.68) * (0.28 + 0.92 * max(ndl, 0.0)) * selfShade;
    vec3 nightBase = vec3(0.06, 0.09, 0.15) * (1.0 - dayMask);

    // Internal cloud lightning flash illumination during storms!
    float flashGlow = uLightningFlash * localStormMask * (0.55 + 0.65 * density);
    vec3 lightning = vec3(0.76, 0.88, 1.0) * flashGlow * 2.1;

    vec3 color = baseWhite * uCloudTint * (sunLit + nightBase) + lightning;

    // Subtle soft forward scatter at limb
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    color += vec3(0.85, 0.92, 1.0) * rim * dayMask * density * 0.16;

    float alpha = density * uOpacity * mix(0.68, 0.96, localStormMask);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92));
  }
`;

export const atmosphereVertexShader = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const atmosphereFragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uColorDay;
  uniform vec3 uColorSunset;
  uniform vec3 uColorNight;
  uniform float uIntensity;
  uniform float uPower;

  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    // BackSide sphere: outward normal faces away from camera near the limb
    float viewDot = clamp(dot(-N, V), 0.0, 1.0);
    float rim = pow(1.0 - viewDot, uPower);

    // Align glow brightest along the sunlit limb and glowing amber around the terminator
    float sunDot = dot(N, L);
    float dayMask = smoothstep(-0.35, 0.45, sunDot);
    float sunsetBand = exp(-pow((sunDot + 0.05) / 0.28, 2.0));

    vec3 col = mix(uColorNight, uColorDay, dayMask);
    col = mix(col, uColorSunset, sunsetBand * 0.58);

    float alpha = rim * uIntensity * mix(0.26, 1.0, dayMask + sunsetBand * 0.45);
    gl_FragColor = vec4(col * alpha * 1.35, alpha);
  }
`;

export const starsVertexShader = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aPhase;

  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    vColor = aColor;
    vTwinkle = 0.72 + 0.28 * sin(uTime * (0.9 + fract(aPhase) * 1.8) + aPhase * 6.2831);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (180.0 / max(1.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const starsFragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    core = pow(core, 2.2);
    gl_FragColor = vec4(vColor * core * vTwinkle, core * vTwinkle);
  }
`;
