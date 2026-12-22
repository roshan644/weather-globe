import * as THREE from 'three';
import { GLOBE_RADIUS, getLocalBasis } from '../earth/geoUtils.js';

/**
 * Volumetric Rain Particle System with surface impact splashes,
 * upward micro-droplet bursts, and branching thunderstorm lightning bolts.
 */
export function createRainSystem(scene) {
  const group = new THREE.Group();
  group.name = 'rain_system';
  scene.add(group);

  const DROP_COUNT = 2200;
  const SPLASH_COUNT = 380;
  const BURST_COUNT = 420;
  const MAX_ALT = 0.24; // Volumetric precipitation column height (world units)
  const PATCH_RADIUS = 0.24; // Angular spread around region tangent

  // Build local-space rain anchored at +Z pole, rotated to active region each frame via quaternion
  const drops = [];
  for (let i = 0; i < DROP_COUNT; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * PATCH_RADIUS;
    drops.push({
      tx: Math.cos(ang) * rad,
      ty: Math.sin(ang) * rad,
      alt: Math.random() * MAX_ALT,
      speed: 0.42 + Math.random() * 0.34,
      len: 0.022 + Math.random() * 0.026,
      alpha: 0.45 + Math.random() * 0.55,
    });
  }

  // Elongated line-segment streaks (2 vertices per drop)
  const linePos = new Float32Array(DROP_COUNT * 2 * 3);
  const lineAlpha = new Float32Array(DROP_COUNT * 2);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('aAlpha', new THREE.BufferAttribute(lineAlpha, 1));

  const lineMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0.76, 0.89, 1.0) },
      uIntensity: { value: 0.0 },
      uLightning: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uLightning;
      varying float vAlpha;
      void main() {
        float a = vAlpha * uIntensity;
        if (a < 0.01) discard;
        vec3 col = mix(uColor, vec3(0.95, 0.98, 1.0), clamp(uLightning * 0.85, 0.0, 1.0));
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const rainLines = new THREE.LineSegments(lineGeo, lineMat);
  rainLines.frustumCulled = false;
  group.add(rainLines);

  // Surface impact splash ripple rings (InstancedMesh seated directly on curved surface!)
  const ringGeo = new THREE.RingGeometry(0.84, 1.0, 20);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xcbe6ff,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const splashMesh = new THREE.InstancedMesh(ringGeo, ringMat, SPLASH_COUNT);
  splashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  splashMesh.frustumCulled = false;
  group.add(splashMesh);

  const splashes = [];
  for (let i = 0; i < SPLASH_COUNT; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * PATCH_RADIUS * 0.96;
    splashes.push({
      tx: Math.cos(ang) * rad,
      ty: Math.sin(ang) * rad,
      phase: Math.random(),
      speed: 1.5 + Math.random() * 1.4,
      maxSize: 0.008 + Math.random() * 0.012,
    });
  }

  // Upward micro-droplet splash burst particles right off the ground surface
  const burstPos = new Float32Array(BURST_COUNT * 3);
  const burstAlpha = new Float32Array(BURST_COUNT);
  const burstGeo = new THREE.BufferGeometry();
  burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
  burstGeo.setAttribute('aAlpha', new THREE.BufferAttribute(burstAlpha, 1));
  const burstMat = new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 0.0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (2.6 + aAlpha * 2.2) * uPixelRatio * (5.2 / max(0.8, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(0.86, 0.95, 1.0, glow * vAlpha * uIntensity * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const burstPoints = new THREE.Points(burstGeo, burstMat);
  burstPoints.frustumCulled = false;
  group.add(burstPoints);

  const bursts = [];
  for (let i = 0; i < BURST_COUNT; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * PATCH_RADIUS * 0.92;
    const sAng = Math.random() * Math.PI * 2;
    bursts.push({
      tx: Math.cos(ang) * rad,
      ty: Math.sin(ang) * rad,
      vx: Math.cos(sAng) * (0.015 + Math.random() * 0.02),
      vy: Math.sin(sAng) * (0.015 + Math.random() * 0.02),
      life: Math.random(),
      rate: 1.8 + Math.random() * 1.6,
      peakAlt: 0.01 + Math.random() * 0.016,
    });
  }

  // Procedural 3D branching lightning bolt group
  const lightningGroup = new THREE.Group();
  group.add(lightningGroup);
  const boltMat = new THREE.LineBasicMaterial({
    color: 0xe6f2ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const boltGlowMat = new THREE.LineBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  let lightningFlash = 0;
  let nextBoltTimer = 1.6;
  let boltMeshes = [];

  function clearBolt() {
    for (const m of boltMeshes) {
      lightningGroup.remove(m);
      m.geometry.dispose();
    }
    boltMeshes = [];
  }

  function spawnLightningBolt() {
    clearBolt();
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * PATCH_RADIUS * 0.58;
    const bx = Math.cos(ang) * rad;
    const by = Math.sin(ang) * rad;
    const startR = GLOBE_RADIUS + MAX_ALT * 0.62;
    const endR = GLOBE_RADIUS + 0.004;

    const addBranch = (x0, y0, r0, x1, y1, r1, segs, jitter, mat, allowSub) => {
      const pts = [];
      let px = x0, py = y0;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const rx = x0 + (x1 - x0) * t + (i > 0 && i < segs ? (Math.random() - 0.5) * jitter : 0);
        const ry = y0 + (y1 - y0) * t + (i > 0 && i < segs ? (Math.random() - 0.5) * jitter : 0);
        const rr = r0 + (r1 - r0) * t;
        const p = localSurfacePoint(rx, ry, rr - GLOBE_RADIUS);
        pts.push(new THREE.Vector3(p.x, p.y, p.z));
        if (allowSub && i > 1 && i < segs - 2 && Math.random() < 0.28) {
          addBranch(
            rx, ry, rr,
            rx + (Math.random() - 0.5) * 0.06,
            ry + (Math.random() - 0.5) * 0.06,
            rr - 0.055 - Math.random() * 0.04,
            5, jitter * 0.65, boltGlowMat, false
          );
        }
        px = rx; py = ry;
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, mat);
      lightningGroup.add(line);
      boltMeshes.push(line);
      return { px, py };
    };

    addBranch(bx, by, startR, bx + (Math.random() - 0.5) * 0.025, by + (Math.random() - 0.5) * 0.025, endR, 11, 0.026, boltMat, true);
    lightningFlash = 1.0;
  }

  // Maps local tangent offset (tx, ty) and altitude above surface onto local-frame sphere around (0, 0, R)
  function localSurfacePoint(tx, ty, alt) {
    const r = GLOBE_RADIUS + alt;
    const d = Math.hypot(tx, ty);
    if (d < 1e-6) return { x: 0, y: 0, z: r };
    const theta = d / GLOBE_RADIUS;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    return {
      x: (tx / d) * sinT * r,
      y: (ty / d) * sinT * r,
      z: cosT * r,
    };
  }

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const upZ = new THREE.Vector3(0, 0, 1);
  const surfNorm = new THREE.Vector3();
  const rotMat = new THREE.Matrix4();
  const basisEast = new THREE.Vector3();
  const basisNorth = new THREE.Vector3();
  const basisUp = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  function update(dt, state) {
    const intensity = state.layers.rain ? Math.max(0, Math.min(1, state.rainIntensity)) : 0;
    group.visible = intensity > 0.01;
    if (!group.visible) {
      lightningFlash = 0;
      return { lightningFlash: 0 };
    }

    // Orient entire rain patch seamlessly onto active (lat, lon) tangent frame
    const basis = getLocalBasis(state.lat, state.lon);
    basisEast.set(basis.east.x, basis.east.y, basis.east.z);
    basisNorth.set(basis.north.x, basis.north.y, basis.north.z);
    basisUp.set(basis.up.x, basis.up.y, basis.up.z);
    rotMat.makeBasis(basisEast, basisNorth, basisUp);
    group.quaternion.setFromRotationMatrix(rotMat);

    // Wind slant vector in local tangent plane
    const windRad = ((state.windDirDeg || 240) * Math.PI) / 180;
    const windScale = Math.min(1.8, (state.windSpeedKmh || 18) / 38);
    const slantX = Math.sin(windRad) * 0.022 * windScale;
    const slantY = Math.cos(windRad) * 0.022 * windScale;

    // 1. Update volumetric falling rain streaks
    const activeDrops = Math.floor(DROP_COUNT * (0.28 + 0.72 * intensity));
    for (let i = 0; i < DROP_COUNT; i++) {
      const d = drops[i];
      const baseIdx = i * 6;
      const aIdx = i * 2;
      if (i >= activeDrops) {
        lineAlpha[aIdx] = 0;
        lineAlpha[aIdx + 1] = 0;
        continue;
      }

      d.alt -= d.speed * (0.7 + intensity * 0.85) * dt;
      d.tx += slantX * dt * 2.8;
      d.ty += slantY * dt * 2.8;

      // Wrap horizontally inside patch & respawn at cloud base
      const rPatch = Math.hypot(d.tx, d.ty);
      if (d.alt < 0.002 || rPatch > PATCH_RADIUS) {
        d.alt = MAX_ALT * (0.75 + Math.random() * 0.25);
        const a = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * PATCH_RADIUS;
        d.tx = Math.cos(a) * rr;
        d.ty = Math.sin(a) * rr;
      }

      const len = d.len * (0.8 + intensity * 0.55);
      const head = localSurfacePoint(d.tx, d.ty, d.alt);
      const tail = localSurfacePoint(d.tx - slantX * 1.15, d.ty - slantY * 1.15, Math.min(MAX_ALT, d.alt + len));

      linePos[baseIdx] = head.x;
      linePos[baseIdx + 1] = head.y;
      linePos[baseIdx + 2] = head.z;
      linePos[baseIdx + 3] = tail.x;
      linePos[baseIdx + 4] = tail.y;
      linePos[baseIdx + 5] = tail.z;

      const fadeEdge = Math.max(0, 1 - rPatch / PATCH_RADIUS);
      const fadeTop = Math.min(1, (MAX_ALT - d.alt) / 0.045);
      const a = d.alpha * (0.35 + 0.65 * fadeEdge) * fadeTop;
      lineAlpha[aIdx] = a;
      lineAlpha[aIdx + 1] = a * 0.08;
    }
    lineGeo.attributes.position.needsUpdate = true;
    lineGeo.attributes.aAlpha.needsUpdate = true;
    lineMat.uniforms.uIntensity.value = 0.22 + intensity * 0.48;

    // 2. Update expanding surface impact splash ripples
    const activeSplashes = Math.floor(SPLASH_COUNT * intensity);
    for (let i = 0; i < SPLASH_COUNT; i++) {
      const s = splashes[i];
      if (i >= activeSplashes) {
        tmpScale.set(0, 0, 0);
        tmpMat.compose(tmpPos.set(0, 0, 0), tmpQuat, tmpScale);
        splashMesh.setMatrixAt(i, tmpMat);
        continue;
      }

      s.phase += s.speed * (0.65 + intensity * 0.7) * dt;
      if (s.phase >= 1) {
        s.phase = s.phase % 1;
        const a = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * PATCH_RADIUS * 0.94;
        s.tx = Math.cos(a) * rr;
        s.ty = Math.sin(a) * rr;
      }

      const p = localSurfacePoint(s.tx, s.ty, 0.0042);
      tmpPos.set(p.x, p.y, p.z);
      surfNorm.copy(tmpPos).normalize();
      tmpQuat.setFromUnitVectors(upZ, surfNorm);
      const sc = s.maxSize * (0.2 + s.phase * 1.15);
      tmpScale.set(sc, sc, sc);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      splashMesh.setMatrixAt(i, tmpMat);

      const fade = (1 - s.phase) * (0.45 + intensity * 0.55);
      tmpColor.setRGB(0.75 * fade, 0.9 * fade, 1.0 * fade);
      splashMesh.setColorAt(i, tmpColor);
    }
    splashMesh.instanceMatrix.needsUpdate = true;
    if (splashMesh.instanceColor) splashMesh.instanceColor.needsUpdate = true;

    // 3. Update micro-droplet splash bursts popping off the surface
    const activeBursts = Math.floor(BURST_COUNT * intensity);
    for (let i = 0; i < BURST_COUNT; i++) {
      const b = bursts[i];
      if (i >= activeBursts) {
        burstAlpha[i] = 0;
        continue;
      }
      b.life += b.rate * dt;
      if (b.life >= 1) {
        b.life = b.life % 1;
        const a = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * PATCH_RADIUS * 0.92;
        b.tx = Math.cos(a) * rr;
        b.ty = Math.sin(a) * rr;
      }
      const arc = 4 * b.life * (1 - b.life);
      const px = b.tx + b.vx * b.life;
      const py = b.ty + b.vy * b.life;
      const alt = 0.004 + arc * b.peakAlt;
      const pt = localSurfacePoint(px, py, alt);
      burstPos[i * 3] = pt.x;
      burstPos[i * 3 + 1] = pt.y;
      burstPos[i * 3 + 2] = pt.z;
      burstAlpha[i] = (1 - b.life) * arc;
    }
    burstGeo.attributes.position.needsUpdate = true;
    burstGeo.attributes.aAlpha.needsUpdate = true;
    burstMat.uniforms.uIntensity.value = intensity;

    // 4. Thunderstorm Lightning Bolts
    const isStorm = state.condition === 'thunderstorm' || intensity > 0.82;
    if (isStorm) {
      nextBoltTimer -= dt;
      if (nextBoltTimer <= 0) {
        spawnLightningBolt();
        nextBoltTimer = 1.4 + Math.random() * 2.8;
      }
    }
    if (lightningFlash > 0.005) {
      lightningFlash = Math.max(0, lightningFlash - dt * 4.2);
      // Secondary realistic flicker pulse
      const flicker = lightningFlash > 0.55 && Math.sin(lightningFlash * 52) > 0.25 ? 1.25 : 1.0;
      boltMat.opacity = Math.min(1, lightningFlash * flicker);
      boltGlowMat.opacity = Math.min(0.75, lightningFlash * 0.65 * flicker);
      lineMat.uniforms.uLightning.value = lightningFlash;
    } else {
      boltMat.opacity = 0;
      boltGlowMat.opacity = 0;
      lineMat.uniforms.uLightning.value = 0;
    }

    return { lightningFlash };
  }

  return {
    group,
    update,
    setPixelRatio(pr) {
      burstMat.uniforms.uPixelRatio.value = Math.min(pr, 2);
    },
  };
}
