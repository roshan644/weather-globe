import * as THREE from 'three';
import { GLOBE_RADIUS, getLocalBasis } from '../earth/geoUtils.js';

/**
 * Falling Snow Particle System with crystalline GLSL flakes, swirling wind drift,
 * and physical progressive 3D snow-drift accumulation mounds on the curved surface.
 */
export function createSnowSystem(scene) {
  const group = new THREE.Group();
  group.name = 'snow_system';
  scene.add(group);

  const FLAKE_COUNT = 2600;
  const DRIFT_COUNT = 160;
  const MAX_ALT = 0.26;
  const PATCH_RADIUS = 0.28;

  // Individual falling snowflake simulation state
  const flakes = [];
  const positions = new Float32Array(FLAKE_COUNT * 3);
  const sizes = new Float32Array(FLAKE_COUNT);
  const phases = new Float32Array(FLAKE_COUNT);
  const alphas = new Float32Array(FLAKE_COUNT);

  for (let i = 0; i < FLAKE_COUNT; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * PATCH_RADIUS;
    flakes.push({
      tx: Math.cos(ang) * rad,
      ty: Math.sin(ang) * rad,
      alt: Math.random() * MAX_ALT,
      fallSpeed: 0.045 + Math.random() * 0.052,
      swayAmp: 0.008 + Math.random() * 0.015,
      swayFreq: 0.7 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      size: 1.6 + Math.pow(Math.random(), 2.2) * 2.8,
    });
    sizes[i] = flakes[i].size;
    phases[i] = flakes[i].phase;
    alphas[i] = 0.45 + Math.random() * 0.5;
  }

  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  flakeGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  flakeGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  flakeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const flakeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uSunColor: { value: new THREE.Color(1.0, 0.98, 0.95) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      attribute float aAlpha;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vAngle;
      void main() {
        vAlpha = aAlpha;
        vAngle = uTime * 0.9 + aPhase;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * (3.6 / max(0.85, -mv.z)), 1.5, 11.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform vec3 uSunColor;
      varying float vAlpha;
      varying float vAngle;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float c = cos(vAngle);
        float s = sin(vAngle);
        uv = vec2(c * uv.x - s * uv.y, s * uv.x + c * uv.y);

        float d = length(uv);
        if (d > 0.5) discard;

        // Soft bokeh outer glow + delicate 6-point hexagonal crystal core
        float ang = atan(uv.y, uv.x);
        float crystal = 0.72 + 0.28 * cos(ang * 6.0);
        float soft = smoothstep(0.5, 0.04, d * mix(1.0, 1.18, 1.0 - crystal));
        float core = smoothstep(0.22, 0.0, d);

        float alpha = (soft * 0.72 + core * 0.32) * vAlpha * uIntensity;
        vec3 col = mix(vec3(0.86, 0.93, 1.0), uSunColor, 0.22);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const snowPoints = new THREE.Points(flakeGeo, flakeMat);
  snowPoints.frustumCulled = false;
  group.add(snowPoints);

  // Physical 3D accumulated snow-drift mounds hugged delicately to the curved surface
  const driftGeo = new THREE.SphereGeometry(1.0, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  // Orient dome cap up along +Z to match local tangent frame
  driftGeo.rotateX(Math.PI * 0.5);
  const driftMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    roughness: 0.85,
    metalness: 0.0,
    transparent: true,
    opacity: 0.68,
    emissive: 0x9bb4cf,
    emissiveIntensity: 0.32,
  });
  const driftMesh = new THREE.InstancedMesh(driftGeo, driftMat, DRIFT_COUNT);
  driftMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  driftMesh.frustumCulled = false;
  group.add(driftMesh);

  const drifts = [];
  for (let i = 0; i < DRIFT_COUNT; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * PATCH_RADIUS * 0.88;
    drifts.push({
      tx: Math.cos(ang) * rad,
      ty: Math.sin(ang) * rad,
      radiusX: 0.012 + Math.random() * 0.022,
      radiusY: 0.010 + Math.random() * 0.018,
      maxHeight: 0.0026 + Math.random() * 0.0038,
      rot: Math.random() * Math.PI * 2,
      edgeFade: Math.max(0.18, 1 - (rad / PATCH_RADIUS) * 0.85),
    });
  }

  function localSurfacePoint(tx, ty, alt) {
    const r = GLOBE_RADIUS + alt;
    const d = Math.hypot(tx, ty);
    if (d < 1e-6) return { x: 0, y: 0, z: r };
    const theta = d / GLOBE_RADIUS;
    return {
      x: (tx / d) * Math.sin(theta) * r,
      y: (ty / d) * Math.sin(theta) * r,
      z: Math.cos(theta) * r,
    };
  }

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const upZ = new THREE.Vector3(0, 0, 1);
  const surfNorm = new THREE.Vector3();
  const rotMat = new THREE.Matrix4();
  const basisEast = new THREE.Vector3();
  const basisNorth = new THREE.Vector3();
  const basisUp = new THREE.Vector3();

  function update(dt, elapsed, state, sunColor) {
    const intensity = state.layers.snow ? Math.max(0, Math.min(1, state.snowIntensity)) : 0;
    const accum = state.layers.snow ? Math.max(0, Math.min(1, state.snowAccum)) : 0;

    group.visible = intensity > 0.01 || accum > 0.02;
    if (!group.visible) return;

    const basis = getLocalBasis(state.lat, state.lon);
    basisEast.set(basis.east.x, basis.east.y, basis.east.z);
    basisNorth.set(basis.north.x, basis.north.y, basis.north.z);
    basisUp.set(basis.up.x, basis.up.y, basis.up.z);
    rotMat.makeBasis(basisEast, basisNorth, basisUp);
    group.quaternion.setFromRotationMatrix(rotMat);

    // 1. Update falling snowflakes with sinusoidal swirl + wind drift
    snowPoints.visible = intensity > 0.01;
    if (snowPoints.visible) {
      const windRad = ((state.windDirDeg || 240) * Math.PI) / 180;
      const windScale = Math.min(2.2, (state.windSpeedKmh || 14) / 28);
      const driftX = Math.sin(windRad) * 0.026 * windScale;
      const driftY = Math.cos(windRad) * 0.026 * windScale;
      const activeCount = Math.floor(FLAKE_COUNT * (0.25 + 0.75 * intensity));

      for (let i = 0; i < FLAKE_COUNT; i++) {
        const f = flakes[i];
        if (i >= activeCount) {
          alphas[i] = 0;
          continue;
        }
        f.alt -= f.fallSpeed * (0.7 + intensity * 0.75) * dt;
        const swirlX = Math.sin(elapsed * f.swayFreq + f.phase) * f.swayAmp;
        const swirlY = Math.cos(elapsed * f.swayFreq * 0.85 + f.phase * 1.3) * f.swayAmp;
        f.tx += (driftX + swirlX * 0.5) * dt;
        f.ty += (driftY + swirlY * 0.5) * dt;

        const rPatch = Math.hypot(f.tx, f.ty);
        if (f.alt < 0.002 || rPatch > PATCH_RADIUS) {
          f.alt = MAX_ALT * (0.8 + Math.random() * 0.2);
          const a = Math.random() * Math.PI * 2;
          const rr = Math.sqrt(Math.random()) * PATCH_RADIUS;
          f.tx = Math.cos(a) * rr;
          f.ty = Math.sin(a) * rr;
        }

        const pt = localSurfacePoint(f.tx, f.ty, f.alt);
        positions[i * 3] = pt.x;
        positions[i * 3 + 1] = pt.y;
        positions[i * 3 + 2] = pt.z;

        const edge = Math.max(0, 1 - rPatch / PATCH_RADIUS);
        const topFade = Math.min(1, (MAX_ALT - f.alt) / 0.05);
        const groundFade = Math.min(1, f.alt / 0.015);
        alphas[i] = (0.45 + 0.55 * edge) * topFade * groundFade;
      }

      flakeGeo.attributes.position.needsUpdate = true;
      flakeGeo.attributes.aAlpha.needsUpdate = true;
      flakeMat.uniforms.uTime.value = elapsed;
      flakeMat.uniforms.uIntensity.value = Math.min(1, 0.3 + intensity * 0.72);
      if (sunColor) flakeMat.uniforms.uSunColor.value.copy(sunColor);
    }

    // 2. Update physical 3D snow drift mounds growing with snow accumulation
    driftMesh.visible = accum > 0.04;
    if (driftMesh.visible) {
      driftMat.opacity = Math.min(0.92, accum * 1.15);
      for (let i = 0; i < DRIFT_COUNT; i++) {
        const d = drifts[i];
        const growth = Math.max(0, Math.min(1, (accum - (i / DRIFT_COUNT) * 0.35) / 0.65)) * d.edgeFade;
        if (growth <= 0.01) {
          tmpScale.set(0, 0, 0);
          tmpMat.compose(tmpPos.set(0, 0, 0), tmpQuat, tmpScale);
        } else {
          const p = localSurfacePoint(d.tx, d.ty, -0.0012);
          tmpPos.set(p.x, p.y, p.z);
          surfNorm.copy(tmpPos).normalize();
          tmpQuat.setFromUnitVectors(upZ, surfNorm);
          spinQuat.setFromAxisAngle(upZ, d.rot);
          tmpQuat.multiply(spinQuat);
          tmpScale.set(d.radiusX * (0.55 + 0.55 * growth), d.radiusY * (0.55 + 0.55 * growth), d.maxHeight * growth);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        }
        driftMesh.setMatrixAt(i, tmpMat);
      }
      driftMesh.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    group,
    update,
    setPixelRatio(pr) {
      flakeMat.uniforms.uPixelRatio.value = Math.min(pr, 2);
    },
  };
}
