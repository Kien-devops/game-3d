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

export function createArenaTextures(): ArenaTextureSet {
  // Floor stone slabs diffuse + bump
  const [fCanvas, fCtx] = makeCanvas(512);
  const [fbCanvas, fbCtx] = makeCanvas(512);

  fCtx.fillStyle = '#18181b';
  fCtx.fillRect(0, 0, 512, 512);
  fbCtx.fillStyle = '#707070';
  fbCtx.fillRect(0, 0, 512, 512);

  const tile = 64;
  for (let y = 0; y < 512; y += tile) {
    const rowShift = (y / tile) % 2 === 0 ? 0 : tile / 2;
    for (let x = -tile; x < 512 + tile; x += tile) {
      const shade = 28 + Math.floor(Math.random() * 14);
      fCtx.fillStyle = `rgb(${shade}, ${shade + 1}, ${shade + 5})`;
      fCtx.fillRect(x + rowShift + 2, y + 2, tile - 4, tile - 4);

      const bVal = 175 + Math.floor(Math.random() * 40);
      fbCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      fbCtx.fillRect(x + rowShift + 3, y + 3, tile - 6, tile - 6);

      // Subtle mineral speckles
      for (let s = 0; s < 14; s += 1) {
        const sx = x + rowShift + 4 + Math.random() * (tile - 8);
        const sy = y + 4 + Math.random() * (tile - 8);
        const alpha = 0.04 + Math.random() * 0.06;
        fCtx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 2})`;
        fCtx.fillRect(sx, sy, 3, 3);
      }
    }
  }

  // Carved stone texture for pillars and battlement walls
  const [sCanvas, sCtx] = makeCanvas(256);
  const [sbCanvas, sbCtx] = makeCanvas(256);
  sCtx.fillStyle = '#27272a';
  sCtx.fillRect(0, 0, 256, 256);
  sbCtx.fillStyle = '#808080';
  sbCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 8; i += 1) {
    const x = i * 32;
    const grad = sCtx.createLinearGradient(x, 0, x + 32, 0);
    grad.addColorStop(0, '#1f1f23');
    grad.addColorStop(0.5, '#35353b');
    grad.addColorStop(1, '#1f1f23');
    sCtx.fillStyle = grad;
    sCtx.fillRect(x, 0, 32, 256);

    const bGrad = sbCtx.createLinearGradient(x, 0, x + 32, 0);
    bGrad.addColorStop(0, '#555555');
    bGrad.addColorStop(0.5, '#dddddd');
    bGrad.addColorStop(1, '#555555');
    sbCtx.fillStyle = bGrad;
    sbCtx.fillRect(x, 0, 32, 256);
  }
  for (let y = 0; y < 256; y += 64) {
    sCtx.fillStyle = 'rgba(0,0,0,0.38)';
    sCtx.fillRect(0, y, 256, 3);
    sbCtx.fillStyle = '#202020';
    sbCtx.fillRect(0, y, 256, 3);
  }

  const floorMap = new THREE.CanvasTexture(fCanvas);
  floorMap.wrapS = THREE.RepeatWrapping;
  floorMap.wrapT = THREE.RepeatWrapping;
  floorMap.repeat.set(5, 5);
  floorMap.colorSpace = THREE.SRGBColorSpace;

  const floorBump = new THREE.CanvasTexture(fbCanvas);
  floorBump.wrapS = THREE.RepeatWrapping;
  floorBump.wrapT = THREE.RepeatWrapping;
  floorBump.repeat.set(5, 5);

  const stoneMap = new THREE.CanvasTexture(sCanvas);
  stoneMap.wrapS = THREE.RepeatWrapping;
  stoneMap.wrapT = THREE.RepeatWrapping;
  stoneMap.colorSpace = THREE.SRGBColorSpace;

  const stoneBump = new THREE.CanvasTexture(sbCanvas);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;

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
