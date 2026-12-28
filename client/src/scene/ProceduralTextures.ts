import * as THREE from 'three';

export interface ArenaTextureSet {
  floorMap: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return [canvas, ctx];
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function drawFloorCrack(
  ctx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  angle: number,
  length: number,
  rng: () => number,
): void {
  const segments = 4 + Math.floor(rng() * 5);
  const step = length / segments;
  let x = startX;
  let y = startY;
  let dir = angle;

  ctx.beginPath();
  ctx.moveTo(x, y);
  bumpCtx.beginPath();
  bumpCtx.moveTo(x, y);

  for (let i = 0; i < segments; i += 1) {
    dir += (rng() - 0.5) * 0.65;
    x += Math.cos(dir) * step;
    y += Math.sin(dir) * step;
    ctx.lineTo(x, y);
    bumpCtx.lineTo(x, y);
  }

  ctx.strokeStyle = 'rgba(18, 15, 14, 0.55)';
  ctx.lineWidth = 1.2 + rng() * 1.1;
  ctx.stroke();

  bumpCtx.strokeStyle = 'rgba(28, 28, 28, 0.8)';
  bumpCtx.lineWidth = 1.6 + rng() * 1.2;
  bumpCtx.stroke();
}

function drawBronzeArcRing(
  ctx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  highlight: string,
  base: string,
  shadow: string,
): void {
  // Recessed dark mortar border around bronze inlay
  ctx.beginPath();
  ctx.arc(cx, cy, (innerR + outerR) / 2, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(20, 16, 13, 0.9)';
  ctx.lineWidth = outerR - innerR + 6;
  ctx.stroke();

  bumpCtx.beginPath();
  bumpCtx.arc(cx, cy, (innerR + outerR) / 2, 0, Math.PI * 2);
  bumpCtx.strokeStyle = '#2a2a2a';
  bumpCtx.lineWidth = outerR - innerR + 6;
  bumpCtx.stroke();

  // Metallic bronze band gradient
  const grad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
  grad.addColorStop(0, shadow);
  grad.addColorStop(0.28, base);
  grad.addColorStop(0.5, highlight);
  grad.addColorStop(0.75, base);
  grad.addColorStop(1, shadow);

  ctx.beginPath();
  ctx.arc(cx, cy, (innerR + outerR) / 2, 0, Math.PI * 2);
  ctx.strokeStyle = grad;
  ctx.lineWidth = outerR - innerR;
  ctx.stroke();

  // Specular bevel lines
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 1, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 224, 166, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, innerR + 1, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(62, 40, 14, 0.7)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Raised bump ridge
  bumpCtx.beginPath();
  bumpCtx.arc(cx, cy, (innerR + outerR) / 2, 0, Math.PI * 2);
  bumpCtx.strokeStyle = '#dcdcdc';
  bumpCtx.lineWidth = Math.max(1.5, outerR - innerR - 1);
  bumpCtx.stroke();
}

function drawSunburstCompass(
  ctx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rng: () => number,
): void {
  // Inner circular medallion base (dark porphyry stone inlay)
  const medGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 118);
  medGrad.addColorStop(0, '#44372f');
  medGrad.addColorStop(0.65, '#312b2b');
  medGrad.addColorStop(1, '#232022');
  ctx.beginPath();
  ctx.arc(cx, cy, 118, 0, Math.PI * 2);
  ctx.fillStyle = medGrad;
  ctx.fill();

  bumpCtx.beginPath();
  bumpCtx.arc(cx, cy, 118, 0, Math.PI * 2);
  bumpCtx.fillStyle = '#a8a8a8';
  bumpCtx.fill();

  // 8 secondary minor sunburst rays
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const tipR = 114;
    const baseR = 26;
    const halfSpread = 0.12;

    const tipX = cx + Math.cos(a) * tipR;
    const tipY = cy + Math.sin(a) * tipR;
    const lX = cx + Math.cos(a - halfSpread) * baseR;
    const lY = cy + Math.sin(a - halfSpread) * baseR;
    const rX = cx + Math.cos(a + halfSpread) * baseR;
    const rY = cy + Math.sin(a + halfSpread) * baseR;

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(lX, lY);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fillStyle = '#8b6330';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(rX, rY);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fillStyle = '#5e401d';
    ctx.fill();

    bumpCtx.beginPath();
    bumpCtx.moveTo(tipX, tipY);
    bumpCtx.lineTo(lX, lY);
    bumpCtx.lineTo(rX, rY);
    bumpCtx.closePath();
    bumpCtx.fillStyle = '#c8c8c8';
    bumpCtx.fill();
  }

  // 8 primary cardinal/diagonal bronze compass points
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    const isCardinal = i % 2 === 0;
    const tipR = isCardinal ? 168 : 142;
    const baseR = 32;
    const halfSpread = isCardinal ? 0.19 : 0.15;

    const tipX = cx + Math.cos(a) * tipR;
    const tipY = cy + Math.sin(a) * tipR;
    const lX = cx + Math.cos(a - halfSpread) * baseR;
    const lY = cy + Math.sin(a - halfSpread) * baseR;
    const rX = cx + Math.cos(a + halfSpread) * baseR;
    const rY = cy + Math.sin(a + halfSpread) * baseR;

    // Dark recessed outline
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(lX, lY);
    ctx.lineTo(cx, cy);
    ctx.lineTo(rX, rY);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(20, 15, 11, 0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Lit left facet
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(lX, lY);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fillStyle = isCardinal ? '#d8a85f' : '#c08f49';
    ctx.fill();

    // Shaded right facet
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(rX, rY);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fillStyle = isCardinal ? '#7d5524' : '#6a471d';
    ctx.fill();

    // Raised bevel in bump map
    bumpCtx.beginPath();
    bumpCtx.moveTo(tipX, tipY);
    bumpCtx.lineTo(lX, lY);
    bumpCtx.lineTo(cx, cy);
    bumpCtx.closePath();
    bumpCtx.fillStyle = '#ececec';
    bumpCtx.fill();

    bumpCtx.beginPath();
    bumpCtx.moveTo(tipX, tipY);
    bumpCtx.lineTo(rX, rY);
    bumpCtx.lineTo(cx, cy);
    bumpCtx.closePath();
    bumpCtx.fillStyle = '#b9b9b9';
    bumpCtx.fill();
  }

  // Concentric bronze combat rings
  drawBronzeArcRing(ctx, bumpCtx, cx, cy, 24, 34, '#e6b970', '#a97a3a', '#5f3f19');
  drawBronzeArcRing(ctx, bumpCtx, cx, cy, 116, 128, '#deb067', '#9c6e32', '#593b17');
  drawBronzeArcRing(ctx, bumpCtx, cx, cy, 246, 258, '#cfa15c', '#916630', '#503515');
  drawBronzeArcRing(ctx, bumpCtx, cx, cy, 434, 448, '#c89a56', '#8a612d', '#4b3214');

  // Degree tick marks on outer combat ring
  for (let i = 0; i < 64; i += 1) {
    const a = (i * Math.PI * 2) / 64;
    const major = i % 8 === 0;
    const medium = i % 4 === 0;
    const r0 = major ? 260 : medium ? 262 : 264;
    const r1 = major ? 286 : medium ? 278 : 272;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.strokeStyle = major ? 'rgba(218, 170, 96, 0.8)' : 'rgba(162, 120, 62, 0.45)';
    ctx.lineWidth = major ? 4 : 2;
    ctx.stroke();

    bumpCtx.beginPath();
    bumpCtx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    bumpCtx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    bumpCtx.strokeStyle = major ? '#d8d8d8' : '#b2b2b2';
    bumpCtx.lineWidth = major ? 4 : 2;
    bumpCtx.stroke();
  }

  // Subtle radial dust/scuff mottling over the bronze for weathered realism
  for (let i = 0; i < 220; i += 1) {
    const a = rng() * Math.PI * 2;
    const dist = 18 + rng() * 440;
    const px = cx + Math.cos(a) * dist;
    const py = cy + Math.sin(a) * dist;
    const rad = 2 + rng() * 7;
    ctx.fillStyle =
      rng() > 0.5
        ? `rgba(182, 152, 118, ${0.03 + rng() * 0.05})`
        : `rgba(18, 15, 16, ${0.04 + rng() * 0.06})`;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Center boss cap
  const bossGrad = ctx.createRadialGradient(cx - 5, cy - 5, 2, cx, cy, 24);
  bossGrad.addColorStop(0, '#f0c87d');
  bossGrad.addColorStop(0.55, '#ad7b36');
  bossGrad.addColorStop(1, '#4f3314');
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fillStyle = bossGrad;
  ctx.fill();

  bumpCtx.beginPath();
  bumpCtx.arc(cx, cy, 22, 0, Math.PI * 2);
  bumpCtx.fillStyle = '#efefef';
  bumpCtx.fill();
}

export function createArenaTextures(): ArenaTextureSet {
  const rng = mulberry32(0xc01055e1);

  // ── Floor: 1024x1024 Radial Colosseum Stone + Inlaid Bronze Compass ──
  const floorSize = 1024;
  const cx = floorSize / 2;
  const cy = floorSize / 2;
  const [fCanvas, fCtx] = makeCanvas(floorSize);
  const [fbCanvas, fbCtx] = makeCanvas(floorSize);

  // Deep mortar base
  fCtx.fillStyle = '#1e1a18';
  fCtx.fillRect(0, 0, floorSize, floorSize);
  fbCtx.fillStyle = '#383838';
  fbCtx.fillRect(0, 0, floorSize, floorSize);

  // Radial rings of dressed sandstone-slate paving slabs
  const rings: ReadonlyArray<{ r0: number; r1: number; count: number; warmBias: number }> = [
    { r0: 0, r1: 122, count: 12, warmBias: 6 },
    { r0: 125, r1: 192, count: 18, warmBias: 8 },
    { r0: 195, r1: 254, count: 24, warmBias: 5 },
    { r0: 257, r1: 318, count: 28, warmBias: 4 },
    { r0: 321, r1: 382, count: 32, warmBias: 3 },
    { r0: 385, r1: 446, count: 36, warmBias: 2 },
    { r0: 449, r1: 520, count: 40, warmBias: 0 },
  ];

  const gapPx = 3;
  for (let ri = 0; ri < rings.length; ri += 1) {
    const ring = rings[ri];
    if (!ring) continue;
    const angularGap = gapPx / Math.max(80, (ring.r0 + ring.r1) / 2);
    const step = (Math.PI * 2) / ring.count;
    const offset = ri % 2 === 0 ? 0 : step * 0.5;

    for (let s = 0; s < ring.count; s += 1) {
      const a0 = offset + s * step + angularGap * 0.5;
      const a1 = offset + (s + 1) * step - angularGap * 0.5;
      const r0 = Math.max(0, ring.r0 + 1.5);
      const r1 = ring.r1 - 1.5;

      // Warm twilight sandstone-slate palette
      const baseLum = 44 + Math.floor(rng() * 20) + ring.warmBias;
      const warm = Math.floor(rng() * 9);
      const red = baseLum + 8 + warm;
      const green = baseLum + 2 + Math.floor(warm * 0.5);
      const blue = baseLum + 1;

      fCtx.beginPath();
      fCtx.arc(cx, cy, r1, a0, a1);
      fCtx.arc(cx, cy, r0, a1, a0, true);
      fCtx.closePath();
      fCtx.fillStyle = `rgb(${red}, ${green}, ${blue})`;
      fCtx.fill();

      // Subtle beveled top edge highlight
      fCtx.strokeStyle = `rgba(215, 192, 162, ${0.06 + rng() * 0.06})`;
      fCtx.lineWidth = 1.5;
      fCtx.stroke();

      // Bump height per slab
      const bVal = 158 + Math.floor(rng() * 52);
      fbCtx.beginPath();
      fbCtx.arc(cx, cy, r1, a0, a1);
      fbCtx.arc(cx, cy, r0, a1, a0, true);
      fbCtx.closePath();
      fbCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      fbCtx.fill();

      // Mineral grain speckles inside each slab
      const speckCount = 8 + Math.floor(rng() * 10);
      for (let k = 0; k < speckCount; k += 1) {
        const sa = a0 + rng() * (a1 - a0);
        const sr = r0 + rng() * (r1 - r0);
        const sx = cx + Math.cos(sa) * sr;
        const sy = cy + Math.sin(sa) * sr;
        const size = 1.5 + rng() * 2.8;
        const isLight = rng() > 0.48;
        fCtx.fillStyle = isLight
          ? `rgba(220, 198, 170, ${0.04 + rng() * 0.07})`
          : `rgba(14, 12, 12, ${0.06 + rng() * 0.1})`;
        fCtx.fillRect(sx, sy, size, size);

        fbCtx.fillStyle = isLight ? 'rgba(235,235,235,0.22)' : 'rgba(90,90,90,0.25)';
        fbCtx.fillRect(sx, sy, size, size);
      }
    }
  }

  // Soft warm sand/dust drift across the combat arena
  const dustGrad = fCtx.createRadialGradient(cx, cy, 40, cx, cy, 512);
  dustGrad.addColorStop(0, 'rgba(186, 146, 98, 0.08)');
  dustGrad.addColorStop(0.55, 'rgba(138, 108, 78, 0.04)');
  dustGrad.addColorStop(0.88, 'rgba(22, 18, 22, 0.22)');
  dustGrad.addColorStop(1, 'rgba(12, 10, 14, 0.48)');
  fCtx.fillStyle = dustGrad;
  fCtx.fillRect(0, 0, floorSize, floorSize);

  // Weathered surface cracks across slabs
  for (let c = 0; c < 42; c += 1) {
    const a = rng() * Math.PI * 2;
    const dist = 135 + rng() * 340;
    drawFloorCrack(
      fCtx,
      fbCtx,
      cx + Math.cos(a) * dist,
      cy + Math.sin(a) * dist,
      rng() * Math.PI * 2,
      24 + rng() * 58,
      rng,
    );
  }

  // Ornate inlaid central bronze compass / sunburst emblem & combat rings
  drawSunburstCompass(fCtx, fbCtx, cx, cy, rng);

  // ── Carved Sandstone-Slate Walls & Pillars: 512x512 ──
  const stoneSize = 512;
  const [sCanvas, sCtx] = makeCanvas(stoneSize);
  const [sbCanvas, sbCtx] = makeCanvas(stoneSize);

  // Recessed mortar base
  sCtx.fillStyle = '#241f1c';
  sCtx.fillRect(0, 0, stoneSize, stoneSize);
  sbCtx.fillStyle = '#303030';
  sbCtx.fillRect(0, 0, stoneSize, stoneSize);

  const courseH = 64;
  const blockW = 128;
  for (let row = 0; row < stoneSize / courseH; row += 1) {
    const y = row * courseH;
    const shift = row % 2 === 0 ? 0 : blockW / 2;

    for (let x = -blockW; x < stoneSize + blockW; x += blockW) {
      const bx = x + shift + 3;
      const by = y + 3;
      const bw = blockW - 6;
      const bh = courseH - 6;

      // Warm sandstone-slate block tone
      const lum = 64 + Math.floor(rng() * 24);
      const warm = 8 + Math.floor(rng() * 10);
      const grad = sCtx.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, `rgb(${lum + warm + 6}, ${lum + 3}, ${lum - 3})`);
      grad.addColorStop(0.5, `rgb(${lum + warm}, ${lum}, ${lum - 5})`);
      grad.addColorStop(1, `rgb(${lum + warm - 8}, ${lum - 8}, ${lum - 11})`);
      sCtx.fillStyle = grad;
      sCtx.fillRect(bx, by, bw, bh);

      // Chiseled upper bevel highlight & lower shadow lip
      sCtx.fillStyle = 'rgba(232, 210, 178, 0.14)';
      sCtx.fillRect(bx, by, bw, 3);
      sCtx.fillStyle = 'rgba(18, 14, 12, 0.35)';
      sCtx.fillRect(bx, by + bh - 3, bw, 3);

      // Bump block face
      const bVal = 165 + Math.floor(rng() * 45);
      const bGrad = sbCtx.createLinearGradient(bx, by, bx, by + bh);
      bGrad.addColorStop(0, `rgb(${bVal + 20}, ${bVal + 20}, ${bVal + 20})`);
      bGrad.addColorStop(0.85, `rgb(${bVal}, ${bVal}, ${bVal})`);
      bGrad.addColorStop(1, `rgb(${bVal - 30}, ${bVal - 30}, ${bVal - 30})`);
      sbCtx.fillStyle = bGrad;
      sbCtx.fillRect(bx, by, bw, bh);

      // Chiseled horizontal tool marks & speckles
      for (let t = 0; t < 18; t += 1) {
        const tx = bx + 4 + rng() * (bw - 12);
        const ty = by + 5 + rng() * (bh - 10);
        const tw = 6 + rng() * 14;
        const light = rng() > 0.5;
        sCtx.fillStyle = light
          ? `rgba(228, 208, 178, ${0.04 + rng() * 0.05})`
          : `rgba(20, 16, 14, ${0.05 + rng() * 0.08})`;
        sCtx.fillRect(tx, ty, tw, 2);

        sbCtx.fillStyle = light ? 'rgba(235,235,235,0.2)' : 'rgba(70,70,70,0.25)';
        sbCtx.fillRect(tx, ty, tw, 2);
      }
    }
  }

  // Subtle vertical weathering streaks along block face
  for (let i = 0; i < 24; i += 1) {
    const vx = rng() * stoneSize;
    const vw = 2 + rng() * 5;
    sCtx.fillStyle = `rgba(20, 16, 14, ${0.05 + rng() * 0.08})`;
    sCtx.fillRect(vx, 0, vw, stoneSize);
  }

  const floorMap = new THREE.CanvasTexture(fCanvas);
  floorMap.wrapS = THREE.ClampToEdgeWrapping;
  floorMap.wrapT = THREE.ClampToEdgeWrapping;
  floorMap.repeat.set(1, 1);
  floorMap.colorSpace = THREE.SRGBColorSpace;
  floorMap.anisotropy = 4;

  const floorBump = new THREE.CanvasTexture(fbCanvas);
  floorBump.wrapS = THREE.ClampToEdgeWrapping;
  floorBump.wrapT = THREE.ClampToEdgeWrapping;
  floorBump.repeat.set(1, 1);
  floorBump.anisotropy = 4;

  const stoneMap = new THREE.CanvasTexture(sCanvas);
  stoneMap.wrapS = THREE.RepeatWrapping;
  stoneMap.wrapT = THREE.RepeatWrapping;
  stoneMap.colorSpace = THREE.SRGBColorSpace;
  stoneMap.anisotropy = 4;

  const stoneBump = new THREE.CanvasTexture(sbCanvas);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;
  stoneBump.anisotropy = 4;

  return {
    floorMap,
    floorBump,
    stoneMap,
    stoneBump,
    dispose: () => {
      floorMap.dispose();
      floorBump.dispose();
      stoneMap.dispose();
      stoneBump.dispose();
    },
  };
}
