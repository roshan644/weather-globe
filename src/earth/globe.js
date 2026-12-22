import * as THREE from 'three';
import { GLOBE_RADIUS, latLonToVector3 } from './geoUtils.js';
import { generateEarthTextures } from './textures.js';
import {
  earthVertexShader,
  earthFragmentShader,
  cloudVertexShader,
  cloudFragmentShader,
  atmosphereVertexShader,
  atmosphereFragmentShader,
  starsVertexShader,
  starsFragmentShader,
} from './shaders.js';

function createCoronaTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
  grad.addColorStop(0.0, 'rgba(255, 252, 240, 1.0)');
  grad.addColorStop(0.08, 'rgba(255, 238, 198, 0.92)');
  grad.addColorStop(0.22, 'rgba(255, 196, 128, 0.34)');
  grad.addColorStop(0.48, 'rgba(130, 178, 255, 0.10)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMoonTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#9ea4ad';
  ctx.fillRect(0, 0, size, size);

  let s = 918273;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967295;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 14;
    const dark = rand() > 0.45 ? 110 + rand() * 35 : 165 + rand() * 40;
    ctx.fillStyle = `rgba(${dark}, ${dark + 2}, ${dark + 6}, ${0.08 + rand() * 0.22})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarfield() {
  const count = 3400;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const phases = new Float32Array(count);

  let seed = 133742;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967295;
  };

  for (let i = 0; i < count; i++) {
    // 30% of stars softly concentrated along a tilted galactic band
    const inBand = i < count * 0.3;
    const theta = rand() * Math.PI * 2;
    let phi;
    if (inBand) {
      phi = Math.acos(Math.max(-1, Math.min(1, (rand() - 0.5) * 0.34 + (rand() - 0.5) * 0.16)));
    } else {
      phi = Math.acos(2 * rand() - 1);
    }
    const r = 36 + rand() * 36;
    let x = r * Math.sin(phi) * Math.cos(theta);
    let y = r * Math.cos(phi);
    let z = r * Math.sin(phi) * Math.sin(theta);

    if (inBand) {
      // Tilt Milky Way band ~32 degrees
      const tilt = 0.56;
      const ny = y * Math.cos(tilt) - z * Math.sin(tilt);
      const nz = y * Math.sin(tilt) + z * Math.cos(tilt);
      y = ny;
      z = nz;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const mag = Math.pow(rand(), 3.2);
    sizes[i] = inBand ? 0.65 + mag * 1.65 : 0.7 + mag * 2.5;
    phases[i] = rand();

    // Realistic blackbody star colors (cool blue, pure white, warm pale amber)
    const tint = rand();
    if (tint < 0.25) {
      colors[i * 3] = 0.76;
      colors[i * 3 + 1] = 0.86;
      colors[i * 3 + 2] = 1.0;
    } else if (tint < 0.78) {
      colors[i * 3] = 0.94;
      colors[i * 3 + 1] = 0.96;
      colors[i * 3 + 2] = 1.0;
    } else {
      colors[i * 3] = 1.0;
      colors[i * 3 + 1] = 0.88;
      colors[i * 3 + 2] = 0.72;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    vertexShader: starsVertexShader,
    fragmentShader: starsFragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return new THREE.Points(geo, mat);
}

/**
 * Builds the complete Earth assembly + celestial backdrop + region pins.
 */
export function createGlobeAssembly(scene, regions) {
  const textures = generateEarthTextures();

  const earthUniforms = {
    uAlbedo: { value: textures.albedoMap },
    uData: { value: textures.dataMap },
    uBump: { value: textures.bumpMap },
    uNightLights: { value: textures.nightLightsMap },
    uBorders: { value: textures.bordersMap },
    uSunDir: { value: new THREE.Vector3(1, 0.2, 0.6).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.97, 0.92) },
    uAmbientColor: { value: new THREE.Color(0.18, 0.25, 0.38) },
    uWeatherTint: { value: new THREE.Color(1.0, 1.0, 1.0) },
    uTime: { value: 0 },
    uCloudCoverage: { value: 0.48 },
    uSnowAccum: { value: 0.0 },
    uRainWetness: { value: 0.0 },
    uLightningFlash: { value: 0.0 },
    uShowCityLights: { value: 1.0 },
    uShowBorders: { value: 0.55 },
    uFocusDir: { value: new THREE.Vector3(0, 0, 1) },
    uFocusRadius: { value: 0.42 },
    uFocusStormStrength: { value: 0.0 },
  };

  const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 128, 96);
  const earthMat = new THREE.ShaderMaterial({
    vertexShader: earthVertexShader,
    fragmentShader: earthFragmentShader,
    uniforms: earthUniforms,
  });
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  earthMesh.name = 'earth_surface';
  scene.add(earthMesh);

  // Volumetric-feeling swirling cloud deck
  const cloudUniforms = {
    uSunDir: earthUniforms.uSunDir,
    uSunColor: earthUniforms.uSunColor,
    uCloudTint: { value: new THREE.Color(1.0, 1.0, 1.0) },
    uTime: { value: 0 },
    uCoverage: { value: 0.48 },
    uOpacity: { value: 0.84 },
    uFocusDir: earthUniforms.uFocusDir,
    uFocusStormStrength: earthUniforms.uFocusStormStrength,
    uLightningFlash: earthUniforms.uLightningFlash,
  };
  const cloudGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.016, 96, 72);
  const cloudMat = new THREE.ShaderMaterial({
    vertexShader: cloudVertexShader,
    fragmentShader: cloudFragmentShader,
    uniforms: cloudUniforms,
    transparent: true,
    depthWrite: false,
  });
  const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
  cloudMesh.name = 'cloud_layer';
  scene.add(cloudMesh);

  // Outer Rayleigh atmosphere halo
  const atmoOuterUniforms = {
    uSunDir: earthUniforms.uSunDir,
    uColorDay: { value: new THREE.Color(0.32, 0.66, 1.0) },
    uColorSunset: { value: new THREE.Color(1.0, 0.48, 0.24) },
    uColorNight: { value: new THREE.Color(0.08, 0.16, 0.34) },
    uIntensity: { value: 0.92 },
    uPower: { value: 4.1 },
  };
  const atmoOuterMesh = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_RADIUS * 1.16, 72, 54),
    new THREE.ShaderMaterial({
      vertexShader: atmosphereVertexShader,
      fragmentShader: atmosphereFragmentShader,
      uniforms: atmoOuterUniforms,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  atmoOuterMesh.name = 'atmosphere_outer';
  scene.add(atmoOuterMesh);

  // Crisp inner limb atmospheric scatter glow
  const atmoInnerUniforms = {
    uSunDir: earthUniforms.uSunDir,
    uColorDay: { value: new THREE.Color(0.45, 0.78, 1.0) },
    uColorSunset: { value: new THREE.Color(1.0, 0.58, 0.32) },
    uColorNight: { value: new THREE.Color(0.10, 0.22, 0.44) },
    uIntensity: { value: 0.52 },
    uPower: { value: 2.3 },
  };
  const atmoInnerMesh = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_RADIUS * 1.032, 72, 54),
    new THREE.ShaderMaterial({
      vertexShader: atmosphereVertexShader,
      fragmentShader: atmosphereFragmentShader,
      uniforms: atmoInnerUniforms,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  atmoInnerMesh.name = 'atmosphere_inner';
  scene.add(atmoInnerMesh);

  // Deep-space twinkling starfield
  const stars = createStarfield();
  scene.add(stars);

  // Distant glowing Sun corona aligned to real solar vector
  const sunSpriteMat = new THREE.SpriteMaterial({
    map: createCoronaTexture(),
    color: new THREE.Color(1.0, 0.96, 0.88),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sunSprite = new THREE.Sprite(sunSpriteMat);
  sunSprite.scale.set(16, 16, 1);
  scene.add(sunSprite);

  // Subtle orbiting Moon for realistic scale & celestial context
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 28, 20),
    new THREE.MeshStandardMaterial({
      map: createMoonTexture(),
      roughness: 0.95,
      metalness: 0.0,
    })
  );
  scene.add(moonMesh);
  const moonLight = new THREE.DirectionalLight(0xfff6e8, 1.9);
  scene.add(moonLight);
  const moonAmbient = new THREE.AmbientLight(0x283854, 0.25);
  scene.add(moonAmbient);

  // Region Pin Markers
  const pinsGroup = new THREE.Group();
  pinsGroup.name = 'region_pins';
  scene.add(pinsGroup);

  const pinDotGeo = new THREE.SphereGeometry(0.018, 12, 12);
  const pinRingGeo = new THREE.RingGeometry(0.028, 0.042, 28);
  const pinEntries = [];

  for (const r of regions) {
    const group = new THREE.Group();
    const pos = latLonToVector3(r.lat, r.lon, GLOBE_RADIUS * 1.006);
    group.position.set(pos.x, pos.y, pos.z);
    group.lookAt(pos.x * 2, pos.y * 2, pos.z * 2);

    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xe6f4ff,
      transparent: true,
      opacity: 0.85,
    });
    const dot = new THREE.Mesh(pinDotGeo, dotMat);
    dot.userData = { regionId: r.id };
    group.add(dot);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(pinRingGeo, ringMat);
    group.add(ring);

    pinsGroup.add(group);
    pinEntries.push({ id: r.id, lat: r.lat, lon: r.lon, group, dot, dotMat, ring, ringMat });
  }

  // Active Focus Reticle Beacon (works anywhere you click on the globe, even outside presets!)
  const focusBeacon = new THREE.Group();
  const focusCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.024, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 })
  );
  const focusRing1 = new THREE.Mesh(
    new THREE.RingGeometry(0.044, 0.056, 36),
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  const focusRing2 = new THREE.Mesh(
    new THREE.RingGeometry(0.072, 0.078, 40),
    new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  focusBeacon.add(focusCore, focusRing1, focusRing2);
  scene.add(focusBeacon);

  function setFocusBeacon(lat, lon) {
    const pos = latLonToVector3(lat, lon, GLOBE_RADIUS * 1.007);
    focusBeacon.position.set(pos.x, pos.y, pos.z);
    focusBeacon.lookAt(pos.x * 2, pos.y * 2, pos.z * 2);
  }

  function update(elapsed, state, sunDirVec) {
    earthUniforms.uTime.value = elapsed;
    cloudUniforms.uTime.value = elapsed;
    stars.material.uniforms.uTime.value = elapsed;

    // Keep sun sprite & moon light aligned with solar vector
    sunSprite.position.copy(sunDirVec).multiplyScalar(42);
    moonLight.position.copy(sunDirVec).multiplyScalar(14);

    // Gently orbit moon far away opposite-ish the sun
    const moonAngle = elapsed * 0.03 + 2.3;
    moonMesh.position.set(Math.cos(moonAngle) * 14.5, Math.sin(moonAngle * 0.7) * 3.8, Math.sin(moonAngle) * 14.5);

    // Animate active beacon pulse (subtler when zoomed close into Focus view)
    const beaconScale = state.cameraMode === 'focus' ? 0.36 : 1.0;
    focusBeacon.scale.setScalar(beaconScale);
    const pulse = (elapsed * 0.85) % 1;
    focusRing1.scale.setScalar(1 + pulse * 0.9);
    focusRing1.material.opacity = (1 - pulse) * (state.cameraMode === 'focus' ? 0.45 : 0.78);
    const pulse2 = (elapsed * 0.85 + 0.5) % 1;
    focusRing2.scale.setScalar(1 + pulse2 * 1.05);
    focusRing2.material.opacity = (1 - pulse2) * (state.cameraMode === 'focus' ? 0.25 : 0.42);

    // Highlight active preset pin
    for (const p of pinEntries) {
      const active = p.id === state.regionId;
      p.dot.scale.setScalar((active ? 1.25 : 0.85) * beaconScale);
      p.dotMat.color.setHex(active ? 0xffffff : 0xbae6fd);
      p.dotMat.opacity = active ? (state.cameraMode === 'focus' ? 0.55 : 0.98) : 0.62;
      p.ring.visible = !active && state.cameraMode !== 'focus';
      p.ring.scale.setScalar(0.95 + 0.16 * Math.sin(elapsed * 2.0 + p.lon));
    }

    pinsGroup.visible = state.layers.pins;
    focusBeacon.visible = state.layers.pins;
  }

  return {
    earthMesh,
    cloudMesh,
    atmoOuterMesh,
    atmoInnerMesh,
    sunSprite,
    stars,
    pinsGroup,
    pinEntries,
    earthUniforms,
    cloudUniforms,
    atmoOuterUniforms,
    atmoInnerUniforms,
    setFocusBeacon,
    update,
    setStarVisibility(vis) {
      stars.visible = vis > 0.05;
    },
    setPixelRatio(pr) {
      stars.material.uniforms.uPixelRatio.value = Math.min(pr, 2);
    },
  };
}
