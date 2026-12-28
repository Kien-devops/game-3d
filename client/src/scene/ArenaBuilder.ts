import * as THREE from 'three';
import { ARENA_PILLARS, ARENA_RADIUS } from '@blade-arena/shared';
import type { ArenaTextureSet } from './ProceduralTextures';

export interface ArenaHandle {
  update: (elapsedSec: number, dtSec: number) => void;
  setQuality: (q: 'high' | 'low') => void;
  dispose: () => void;
}

interface BrazierAnimState {
  outerFlame: THREE.Mesh;
  midFlame: THREE.Mesh;
  coreFlame: THREE.Mesh;
  floorPool: THREE.Mesh;
  floorPoolMat: THREE.MeshBasicMaterial;
  phase: number;
}

interface EmberParticleData {
  originX: number;
  originZ: number;
  height: number;
  maxHeight: number;
  speed: number;
  swirlRadius: number;
  swirlSpeed: number;
  phase: number;
  fromBrazier: boolean;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    vec3 nadirCol   = vec3(0.055, 0.048, 0.075);
    vec3 horizonCol = vec3(0.54, 0.27, 0.14);
    vec3 duskIndigo = vec3(0.14, 0.16, 0.29);
    vec3 zenithCol  = vec3(0.03, 0.05, 0.13);

    vec3 col;
    if (dir.y < 0.0) {
      float below = clamp(-dir.y * 3.5, 0.0, 1.0);
      col = mix(horizonCol * 0.55, nadirCol, below);
    } else {
      float duskBand = smoothstep(0.0, 0.24, h);
      float upperBand = smoothstep(0.16, 0.85, h);
      col = mix(horizonCol, duskIndigo, duskBand);
      col = mix(col, zenithCol, upperBand);
    }

    // Directional amber twilight glow near the low horizon
    vec3 sunDir = normalize(vec3(0.62, 0.14, -0.77));
    float sunDot = max(dot(dir, sunDir), 0.0);
    float horizonGlow = pow(sunDot, 5.0) * (1.0 - smoothstep(0.0, 0.38, h));
    col += vec3(0.55, 0.29, 0.11) * horizonGlow * 0.72;

    // Subtle crisp twinkling twilight stars above the dusk haze
    if (h > 0.14) {
      vec2 starUv = dir.xz / (h + 0.12) * 34.0;
      vec2 cell = floor(starUv);
      vec2 local = fract(starUv) - 0.5;
      float rnd = hash21(cell);
      if (rnd > 0.968) {
        float d = length(local);
        float twinkle = 0.65 + 0.35 * sin(uTime * (1.6 + rnd * 3.2) + rnd * 62.83);
        float star = smoothstep(0.11, 0.0, d) * smoothstep(0.14, 0.42, h) * twinkle;
        col += vec3(0.92, 0.9, 1.0) * star * 0.85;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const BANNER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;
    // Pin top edge (uv.y == 1.0), ripple lower cloth smoothly in wind
    float hang = 1.0 - uv.y;
    float wave = sin(uTime * 2.1 + aPhase + uv.y * 4.2) * 0.16
               + sin(uTime * 3.7 + aPhase * 1.7 + uv.x * 3.0) * 0.05;
    pos.z += wave * hang * hang;
    pos.x += cos(uTime * 1.4 + aPhase) * 0.03 * hang;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BANNER_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uTrimColor;
  varying vec2 vUv;

  void main() {
    // Taper bottom into swallowtail pennant shape
    float v = vUv.y;
    float u = abs(vUv.x - 0.5) * 2.0;

    if (v < 0.22) {
      float notch = (0.22 - v) / 0.22;
      if (u < notch * 0.88) {
        discard;
      }
    }

    vec3 col = uPrimaryColor;

    // Subtle fabric fold shading
    float fold = 0.88 + 0.12 * sin(vUv.x * 18.84 + vUv.y * 6.0);
    col *= fold;

    // Woven bronze-gold vertical side borders and emblem diamond
    float edgeBorder = smoothstep(0.76, 0.84, u);
    float topBand = smoothstep(0.88, 0.92, v);
    float chevronDist = abs((v - 0.54) + u * 0.22);
    float emblem = 1.0 - smoothstep(0.035, 0.055, chevronDist);
    float trimMask = clamp(max(max(edgeBorder, topBand), emblem * step(u, 0.62)), 0.0, 1.0);
    col = mix(col, uTrimColor, trimMask);

    // Slight darkening toward top shadow beneath arch
    col *= mix(0.82, 1.06, 1.0 - v * 0.45);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function createRadialGlowTexture(
  size: number,
  innerHex: string,
  midHex: string,
  outerRgba: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.35, midHex);
  grad.addColorStop(1, outerRgba);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildColosseumArena(scene: THREE.Scene, textures: ArenaTextureSet): ArenaHandle {
  const root = new THREE.Group();
  root.name = 'colosseum_arena';
  scene.add(root);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const localTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    localTextures.push(t);
    return t;
  };

  // Shared materials
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.14,
      color: 0xd9c8b4,
      roughness: 0.86,
      metalness: 0.12,
    }),
  );

  const darkStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.12,
      color: 0x7e7166,
      roughness: 0.9,
      metalness: 0.1,
    }),
  );

  const trimStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x574c44,
      roughness: 0.68,
      metalness: 0.24,
    }),
  );

  const forgedIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a292d,
      roughness: 0.42,
      metalness: 0.88,
    }),
  );

  const antiqueBronzeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb0803f,
      roughness: 0.34,
      metalness: 0.86,
    }),
  );

  // ── 1. Twilight Gradient Sky Dome ──
  const skyUniforms = {
    uTime: { value: 0 },
  };
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
  const skyDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(118, 32, 20)), skyMat);
  skyDome.name = 'sky_dome';
  root.add(skyDome);

  // ── 2. Arena Combat Floor + Beveled Stone Rim ──
  const floorDiskMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.floorMap,
      bumpMap: textures.floorBump,
      bumpScale: 0.09,
      roughness: 0.76,
      metalness: 0.18,
    }),
  );
  const floorSurface = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(ARENA_RADIUS, 64)), floorDiskMat);
  floorSurface.rotation.x = -Math.PI / 2;
  floorSurface.position.y = 0;
  floorSurface.receiveShadow = true;
  root.add(floorSurface);

  // Solid foundation plinth beneath the floor
  const foundation = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(ARENA_RADIUS + 1.4, ARENA_RADIUS + 2.2, 1.8, 48)),
    darkStoneMat,
  );
  foundation.position.y = -0.92;
  foundation.receiveShadow = true;
  root.add(foundation);

  // Raised beveled bronze inner border & stone curb
  const floorBronzeRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(ARENA_RADIUS - 0.18, 0.13, 10, 64)),
    antiqueBronzeMat,
  );
  floorBronzeRim.rotation.x = Math.PI / 2;
  floorBronzeRim.position.y = 0.04;
  root.add(floorBronzeRim);

  const outerCurb = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(ARENA_RADIUS + 0.55, 0.42, 10, 48)),
    trimStoneMat,
  );
  outerCurb.rotation.x = Math.PI / 2;
  outerCurb.position.y = 0.2;
  outerCurb.receiveShadow = true;
  root.add(outerCurb);

  // Outer battlement ring wall
  const innerWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.14,
      color: 0xc4b19d,
      roughness: 0.88,
      metalness: 0.1,
      side: THREE.DoubleSide,
    }),
  );
  const ringWall = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(ARENA_RADIUS + 0.95, ARENA_RADIUS + 1.25, 1.9, 48, 1, true)),
    innerWallMat,
  );
  ringWall.position.y = 0.95;
  ringWall.receiveShadow = true;
  root.add(ringWall);

  // Coping ring atop inner battlement wall
  const wallCoping = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(ARENA_RADIUS + 1.0, 0.28, 8, 48)),
    trimStoneMat,
  );
  wallCoping.rotation.x = Math.PI / 2;
  wallCoping.position.y = 1.95;
  root.add(wallCoping);

  // ── 3. Multi-Tier Colosseum Amphitheater (InstancedMesh) ──
  const dummy = new THREE.Object3D();

  // Crenelated battlement merlons around the arena wall (48 instances)
  const merlonCount = 48;
  const merlonGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.72, 0.56));
  const merlons = new THREE.InstancedMesh(merlonGeo, stoneMat, merlonCount);
  const merlonRadius = ARENA_RADIUS + 1.1;
  for (let i = 0; i < merlonCount; i += 1) {
    const a = (i / merlonCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * merlonRadius, 2.38, Math.sin(a) * merlonRadius);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    merlons.setMatrixAt(i, dummy.matrix);
  }
  merlons.instanceMatrix.needsUpdate = true;
  root.add(merlons);

  // Lower & upper tiered spectator seating rings
  const tierDefs: ReadonlyArray<{ innerR: number; outerR: number; y: number; h: number }> = [
    { innerR: ARENA_RADIUS + 1.3, outerR: ARENA_RADIUS + 4.4, y: 1.5, h: 1.4 },
    { innerR: ARENA_RADIUS + 4.1, outerR: ARENA_RADIUS + 7.1, y: 2.8, h: 1.5 },
    { innerR: ARENA_RADIUS + 6.8, outerR: ARENA_RADIUS + 9.9, y: 4.2, h: 1.7 },
    { innerR: ARENA_RADIUS + 9.6, outerR: ARENA_RADIUS + 13.8, y: 5.7, h: 1.9 },
  ];

  for (let ti = 0; ti < tierDefs.length; ti += 1) {
    const t = tierDefs[ti];
    if (!t) continue;
    const riser = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(t.innerR, t.innerR, t.h, 48, 1, true)),
      innerWallMat,
    );
    riser.position.y = t.y;
    root.add(riser);

    const tread = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(t.innerR, t.outerR, 48)),
      ti % 2 === 0 ? darkStoneMat : trimStoneMat,
    );
    tread.rotation.x = -Math.PI / 2;
    tread.position.y = t.y + t.h * 0.5;
    root.add(tread);
  }

  // Outer enclosing gallery wall behind colonnade
  const galleryWall = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(ARENA_RADIUS + 13.7, ARENA_RADIUS + 14.3, 12.2, 48, 1, true)),
    innerWallMat,
  );
  galleryWall.position.y = 7.4;
  root.add(galleryWall);

  // Upper gallery cornice crown ring
  const upperCornice = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(ARENA_RADIUS + 10.6, 0.55, 8, 48)),
    trimStoneMat,
  );
  upperCornice.rotation.x = Math.PI / 2;
  upperCornice.position.y = 12.35;
  root.add(upperCornice);

  // 16 Colonnade Arches & Columns encircling the upper gallery (InstancedMesh)
  const colCount = 16;
  const colRadius = ARENA_RADIUS + 10.4;
  const colShaftGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.78, 5.4, 10));
  const colCapGeo = trackGeo(new THREE.BoxGeometry(1.9, 0.55, 1.9));
  const colArchGeo = trackGeo(new THREE.BoxGeometry(6.8, 1.25, 1.45));
  const colPierTopGeo = trackGeo(new THREE.BoxGeometry(1.2, 0.9, 1.2));

  const colShafts = new THREE.InstancedMesh(colShaftGeo, stoneMat, colCount);
  const colCaps = new THREE.InstancedMesh(colCapGeo, trimStoneMat, colCount);
  const colBases = new THREE.InstancedMesh(colCapGeo, trimStoneMat, colCount);
  const colArches = new THREE.InstancedMesh(colArchGeo, stoneMat, colCount);
  const colFinials = new THREE.InstancedMesh(colPierTopGeo, trimStoneMat, colCount);

  for (let i = 0; i < colCount; i += 1) {
    const a = (i / colCount) * Math.PI * 2;
    const cx = Math.cos(a) * colRadius;
    const cz = Math.sin(a) * colRadius;
    const rotY = -a + Math.PI / 2;

    // Column shaft
    dummy.position.set(cx, 9.2, cz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    colShafts.setMatrixAt(i, dummy.matrix);

    // Capital
    dummy.position.set(cx, 11.9, cz);
    dummy.updateMatrix();
    colCaps.setMatrixAt(i, dummy.matrix);

    // Plinth base
    dummy.position.set(cx, 6.55, cz);
    dummy.updateMatrix();
    colBases.setMatrixAt(i, dummy.matrix);

    // Roof finial block above column
    dummy.position.set(cx, 13.4, cz);
    dummy.updateMatrix();
    colFinials.setMatrixAt(i, dummy.matrix);

    // Arch lintel bridging to next column
    const midA = ((i + 0.5) / colCount) * Math.PI * 2;
    const archR = colRadius + 0.1;
    dummy.position.set(Math.cos(midA) * archR, 12.15, Math.sin(midA) * archR);
    dummy.rotation.set(0, -midA + Math.PI / 2, 0);
    dummy.updateMatrix();
    colArches.setMatrixAt(i, dummy.matrix);
  }
  colShafts.instanceMatrix.needsUpdate = true;
  colCaps.instanceMatrix.needsUpdate = true;
  colBases.instanceMatrix.needsUpdate = true;
  colFinials.instanceMatrix.needsUpdate = true;
  colArches.instanceMatrix.needsUpdate = true;
  root.add(colShafts, colCaps, colBases, colFinials, colArches);

  // Swaying Emerald & Crimson War Banners suspended between colonnade columns
  const bannerUniformsEmerald = {
    uTime: { value: 0 },
    uPrimaryColor: { value: new THREE.Color(0x0f6b4a) },
    uTrimColor: { value: new THREE.Color(0xd9a756) },
  };
  const bannerUniformsCrimson = {
    uTime: { value: 0 },
    uPrimaryColor: { value: new THREE.Color(0x8e1f2d) },
    uTrimColor: { value: new THREE.Color(0xd9a756) },
  };

  const emeraldBannerMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: BANNER_VERTEX_SHADER,
      fragmentShader: BANNER_FRAGMENT_SHADER,
      uniforms: bannerUniformsEmerald,
      side: THREE.DoubleSide,
    }),
  );
  const crimsonBannerMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: BANNER_VERTEX_SHADER,
      fragmentShader: BANNER_FRAGMENT_SHADER,
      uniforms: bannerUniformsCrimson,
      side: THREE.DoubleSide,
    }),
  );

  const crossbarGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 1.55, 6));
  const crossbars = new THREE.InstancedMesh(crossbarGeo, antiqueBronzeMat, colCount);

  for (let i = 0; i < colCount; i += 1) {
    const midA = ((i + 0.5) / colCount) * Math.PI * 2;
    const bannerR = colRadius - 0.55;
    const bx = Math.cos(midA) * bannerR;
    const bz = Math.sin(midA) * bannerR;
    const faceInwardY = -midA - Math.PI / 2;

    const bannerGeo = trackGeo(new THREE.PlaneGeometry(1.22, 3.9, 1, 6));
    const posAttr = bannerGeo.attributes.position;
    if (!posAttr) continue;
    const phaseAttr = new Float32Array(posAttr.count);
    phaseAttr.fill(i * 0.92);
    bannerGeo.setAttribute('aPhase', new THREE.BufferAttribute(phaseAttr, 1));

    const bannerMesh = new THREE.Mesh(
      bannerGeo,
      i % 2 === 0 ? emeraldBannerMat : crimsonBannerMat,
    );
    bannerMesh.position.set(bx, 9.45, bz);
    bannerMesh.rotation.y = faceInwardY;
    root.add(bannerMesh);

    // Horizontal bronze mounting crossbar
    dummy.position.set(bx, 11.42, bz);
    dummy.rotation.set(0, faceInwardY, Math.PI / 2);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    crossbars.setMatrixAt(i, dummy.matrix);
  }
  crossbars.instanceMatrix.needsUpdate = true;
  root.add(crossbars);

  // ── 4. 4 Carved Combat Pillars (exact ARENA_PILLARS coordinates) ──
  for (const p of ARENA_PILLARS) {
    const pillarGroup = new THREE.Group();
    pillarGroup.name = `pillar_${p.id}`;
    pillarGroup.position.set(p.x, 0, p.z);

    // Stepped octagonal plinth base
    const lowerPlinth = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(p.radius * 1.18, p.radius * 1.26, 0.34, 8)),
      trimStoneMat,
    );
    lowerPlinth.position.y = 0.17;
    lowerPlinth.receiveShadow = true;
    pillarGroup.add(lowerPlinth);

    const upperPlinth = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(p.radius * 1.08, p.radius * 1.15, 0.28, 8)),
      darkStoneMat,
    );
    upperPlinth.position.y = 0.46;
    upperPlinth.receiveShadow = true;
    pillarGroup.add(upperPlinth);

    // Fluted carved stone shaft matching collision radius
    const shaft = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(p.radius * 0.96, p.radius * 1.02, p.height - 0.55, 12)),
      stoneMat,
    );
    shaft.position.y = p.height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    pillarGroup.add(shaft);

    // Dual forged-iron collar bands + antique bronze rivets rim
    const collarHeights = [p.height * 0.28, p.height * 0.72];
    for (const cy of collarHeights) {
      const collar = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(p.radius * 1.01, 0.11, 8, 16)),
        forgedIronMat,
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.y = cy;
      pillarGroup.add(collar);

      const bronzeBead = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(p.radius * 1.03, 0.035, 6, 16)),
        antiqueBronzeMat,
      );
      bronzeBead.rotation.x = Math.PI / 2;
      bronzeBead.position.y = cy;
      pillarGroup.add(bronzeBead);
    }

    // Carved capital + top abacus slab
    const capitalFlare = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(p.radius * 1.24, p.radius * 0.98, 0.45, 10)),
      trimStoneMat,
    );
    capitalFlare.position.y = p.height - 0.18;
    capitalFlare.castShadow = true;
    pillarGroup.add(capitalFlare);

    const abacus = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(p.radius * 2.28, 0.24, p.radius * 2.28)),
      stoneMat,
    );
    abacus.position.y = p.height + 0.15;
    abacus.castShadow = true;
    pillarGroup.add(abacus);

    root.add(pillarGroup);
  }

  // ── 5. 4 Ornate Corner Braziers + Baked Warm Floor Light Pools (NO PointLights!) ──
  const poolTex = trackTex(
    createRadialGlowTexture(
      256,
      'rgba(255, 165, 58, 0.46)',
      'rgba(224, 96, 26, 0.18)',
      'rgba(224, 96, 26, 0.0)',
    ),
  );
  const emberCoalMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x9a2e08 }),
  );
  const outerFlameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xea580c,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const midFlameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const coreFlameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const brazierAngles = [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75, -Math.PI * 0.25];
  const brazierRadius = ARENA_RADIUS + 0.95;
  const brazierStates: BrazierAnimState[] = [];
  const brazierOrigins: Array<{ x: number; z: number; y: number }> = [];

  for (let i = 0; i < brazierAngles.length; i += 1) {
    const a = brazierAngles[i];
    if (a === undefined) continue;
    const bx = Math.cos(a) * brazierRadius;
    const bz = Math.sin(a) * brazierRadius;

    const brazierGroup = new THREE.Group();
    brazierGroup.position.set(bx, 0, bz);

    // Pedestal base
    const pedBase = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.68, 0.84, 0.55, 8)),
      trimStoneMat,
    );
    pedBase.position.y = 0.275;
    brazierGroup.add(pedBase);

    const pedShaft = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 1.85, 8)),
      forgedIronMat,
    );
    pedShaft.position.y = 1.45;
    brazierGroup.add(pedShaft);

    const collarRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.42, 0.06, 6, 12)),
      antiqueBronzeMat,
    );
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.y = 2.28;
    brazierGroup.add(collarRing);

    // Ornate flared fire bowl
    const bowl = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.86, 0.42, 0.52, 8)),
      forgedIronMat,
    );
    bowl.position.y = 2.52;
    brazierGroup.add(bowl);

    const bowlLip = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.86, 0.065, 6, 16)),
      antiqueBronzeMat,
    );
    bowlLip.rotation.x = Math.PI / 2;
    bowlLip.position.y = 2.78;
    brazierGroup.add(bowlLip);

    // Glowing coal mound
    const coals = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.64, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      emberCoalMat,
    );
    coals.position.y = 2.56;
    brazierGroup.add(coals);

    // Layered animated flame cones
    const outerFlame = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.54, 1.55, 7)), outerFlameMat);
    outerFlame.position.y = 3.35;
    brazierGroup.add(outerFlame);

    const midFlame = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.38, 1.25, 7)), midFlameMat);
    midFlame.position.y = 3.22;
    brazierGroup.add(midFlame);

    const coreFlame = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.22, 0.88, 6)), coreFlameMat);
    coreFlame.position.y = 3.08;
    brazierGroup.add(coreFlame);

    root.add(brazierGroup);
    brazierOrigins.push({ x: bx, z: bz, y: 3.1 });

    // Baked warm glowing floor light pool shifted slightly inside arena boundary
    const poolX = Math.cos(a) * (ARENA_RADIUS - 2.35);
    const poolZ = Math.sin(a) * (ARENA_RADIUS - 2.35);
    const floorPoolMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: poolTex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const floorPool = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(6.8, 24)), floorPoolMat);
    floorPool.rotation.x = -Math.PI / 2;
    floorPool.position.set(poolX, 0.03, poolZ);
    root.add(floorPool);

    brazierStates.push({
      outerFlame,
      midFlame,
      coreFlame,
      floorPool,
      floorPoolMat,
      phase: i * 1.57 + 0.4,
    });
  }

  // ── 6. Ambient Rising Ember Particles (THREE.Points) ──
  const emberCount = 112;
  const emberPositions = new Float32Array(emberCount * 3);
  const emberColors = new Float32Array(emberCount * 3);
  const emberData: EmberParticleData[] = [];

  for (let i = 0; i < emberCount; i += 1) {
    const fromBrazier = i < 64;
    let ox = 0;
    let oz = 0;
    if (fromBrazier) {
      const origin = brazierOrigins[i % brazierOrigins.length];
      if (!origin) continue;
      ox = origin.x + (Math.random() - 0.5) * 0.9;
      oz = origin.z + (Math.random() - 0.5) * 0.9;
    } else {
      const ang = Math.random() * Math.PI * 2;
      const rad = 3.5 + Math.random() * (ARENA_RADIUS + 2.0);
      ox = Math.cos(ang) * rad;
      oz = Math.sin(ang) * rad;
    }

    const maxH = fromBrazier ? 7.5 + Math.random() * 6.5 : 8.5 + Math.random() * 9.0;
    const initialH = fromBrazier ? 2.9 + Math.random() * (maxH - 2.9) : Math.random() * maxH;

    emberData.push({
      originX: ox,
      originZ: oz,
      height: initialH,
      maxHeight: maxH,
      speed: fromBrazier ? 1.15 + Math.random() * 1.45 : 0.45 + Math.random() * 0.75,
      swirlRadius: fromBrazier ? 0.35 + Math.random() * 0.95 : 0.6 + Math.random() * 1.8,
      swirlSpeed: 0.7 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      fromBrazier,
    });

    emberPositions[i * 3] = ox;
    emberPositions[i * 3 + 1] = initialH;
    emberPositions[i * 3 + 2] = oz;

    // Warm amber-to-gold gradient tint
    const tint = Math.random();
    emberColors[i * 3] = 1.0;
    emberColors[i * 3 + 1] = 0.42 + tint * 0.45;
    emberColors[i * 3 + 2] = 0.08 + tint * 0.22;
  }

  const emberGeo = trackGeo(new THREE.BufferGeometry());
  const emberPosAttr = new THREE.BufferAttribute(emberPositions, 3);
  emberGeo.setAttribute('position', emberPosAttr);
  emberGeo.setAttribute('color', new THREE.BufferAttribute(emberColors, 3));

  const emberTex = trackTex(
    createRadialGlowTexture(
      64,
      'rgba(255, 240, 180, 1.0)',
      'rgba(255, 140, 32, 0.75)',
      'rgba(255, 90, 0, 0.0)',
    ),
  );
  const emberMat = trackMat(
    new THREE.PointsMaterial({
      size: 0.38,
      map: emberTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.name = 'rising_embers';
  root.add(embers);

  let currentQuality: 'high' | 'low' = 'high';

  return {
    update(elapsedSec: number, dtSec: number): void {
      const safeDt = Math.min(Math.max(dtSec, 0), 0.1);

      // Animate sky star twinkle & swaying banners
      skyUniforms.uTime.value = elapsedSec;
      bannerUniformsEmerald.uTime.value = elapsedSec;
      bannerUniformsCrimson.uTime.value = elapsedSec;

      // Animate braziers & pulsing warm floor pools
      for (const b of brazierStates) {
        const flicker =
          0.9 +
          Math.sin(elapsedSec * 7.8 + b.phase) * 0.09 +
          Math.sin(elapsedSec * 14.3 + b.phase * 1.9) * 0.045;
        const swayX = Math.sin(elapsedSec * 5.2 + b.phase) * 0.08;
        const swayZ = Math.cos(elapsedSec * 4.4 + b.phase * 1.3) * 0.08;

        b.outerFlame.scale.set(0.95 + flicker * 0.08, flicker * 1.06, 0.95 + flicker * 0.08);
        b.outerFlame.rotation.set(swayX, elapsedSec * 0.6 + b.phase, swayZ);

        b.midFlame.scale.set(0.92 + flicker * 0.1, flicker * 1.12, 0.92 + flicker * 0.1);
        b.midFlame.rotation.set(-swayZ * 0.8, -elapsedSec * 0.9 + b.phase, swayX * 0.8);

        b.coreFlame.scale.set(0.9 + flicker * 0.12, 0.95 + flicker * 0.15, 0.9 + flicker * 0.12);

        if (currentQuality === 'high') {
          b.floorPoolMat.opacity = 0.6 + (flicker - 0.85) * 0.7;
          const poolScale = 0.96 + flicker * 0.06;
          b.floorPool.scale.set(poolScale, poolScale, 1);
        }
      }

      // Gently drift rising embers upward
      if (embers.visible) {
        for (let i = 0; i < emberCount; i += 1) {
          const e = emberData[i];
          if (!e) continue;
          e.height += e.speed * safeDt;
          if (e.height > e.maxHeight) {
            e.height = e.fromBrazier ? 2.85 : 0.25;
          }

          const angle = elapsedSec * e.swirlSpeed + e.phase;
          const driftFactor = e.fromBrazier ? (e.height - 2.6) * 0.12 : 1.0;
          emberPositions[i * 3] = e.originX + Math.cos(angle) * e.swirlRadius * driftFactor;
          emberPositions[i * 3 + 1] = e.height;
          emberPositions[i * 3 + 2] = e.originZ + Math.sin(angle) * e.swirlRadius * driftFactor;
        }
        emberPosAttr.needsUpdate = true;
      }
    },

    setQuality(q: 'high' | 'low'): void {
      currentQuality = q;
      const isHigh = q === 'high';
      embers.visible = isHigh;
      for (const b of brazierStates) {
        b.coreFlame.visible = isHigh;
        b.floorPoolMat.opacity = isHigh ? 0.72 : 0.55;
      }
    },

    dispose(): void {
      scene.remove(root);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of localTextures) t.dispose();
    },
  };
}
