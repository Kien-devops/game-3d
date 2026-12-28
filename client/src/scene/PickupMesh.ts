import * as THREE from 'three';
import type { ItemPickup, ItemType } from '@blade-arena/shared';

function colorForItem(type: ItemType): number {
  switch (type) {
    case 'flame_blade':
      return 0xf59e0b;
    case 'aegis_shield':
      return 0x38bdf8;
    case 'heal_orb':
      return 0x10b981;
    case 'haste_boots':
      return 0xeab308;
    default: {
      const _exhaustive: never = type;
      throw new Error(`Unhandled item type: ${String(_exhaustive)}`);
    }
  }
}

function createShieldShape(width: number, height: number): THREE.Shape {
  const halfW = width / 2;
  const topY = height / 2;
  const shoulderY = height * 0.08;
  const bottomY = -height / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-halfW, topY * 0.86);
  shape.quadraticCurveTo(0, topY * 1.06, halfW, topY * 0.86);
  shape.lineTo(halfW, shoulderY);
  shape.quadraticCurveTo(halfW * 0.85, bottomY * 0.55, 0, bottomY);
  shape.quadraticCurveTo(-halfW * 0.85, bottomY * 0.55, -halfW, shoulderY);
  shape.closePath();
  return shape;
}

function createBladeShape(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.72);
  shape.lineTo(0.085, 0.42);
  shape.lineTo(0.095, -0.26);
  shape.lineTo(-0.095, -0.26);
  shape.lineTo(-0.085, 0.42);
  shape.closePath();
  return shape;
}

function createChevronShape(scale: number): THREE.Shape {
  const s = scale;
  const shape = new THREE.Shape();
  shape.moveTo(-0.34 * s, -0.18 * s);
  shape.lineTo(0, 0.24 * s);
  shape.lineTo(0.34 * s, -0.18 * s);
  shape.lineTo(0.2 * s, -0.18 * s);
  shape.lineTo(0, 0.06 * s);
  shape.lineTo(-0.2 * s, -0.18 * s);
  shape.closePath();
  return shape;
}

function buildFlameBlade(group: THREE.Group, accentMat: THREE.MeshStandardMaterial): THREE.Object3D {
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    metalness: 0.92,
    roughness: 0.16,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.88,
    roughness: 0.22,
    emissive: 0x78350f,
    emissiveIntensity: 0.25,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x3f3f46,
    roughness: 0.72,
    metalness: 0.15,
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const bladeGeo = new THREE.ExtrudeGeometry(createBladeShape(), {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  bladeGeo.center();
  const blade = new THREE.Mesh(bladeGeo, steelMat);
  blade.position.y = 0.22;

  const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.62, 0.092), accentMat);
  fuller.position.y = 0.12;

  const guardBar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.085, 0.11), goldMat);
  guardBar.position.y = -0.28;

  const guardTipGeo = new THREE.ConeGeometry(0.068, 0.16, 4);
  const guardTipL = new THREE.Mesh(guardTipGeo, goldMat);
  guardTipL.position.set(-0.31, -0.26, 0);
  guardTipL.rotation.z = Math.PI / 2 - 0.18;
  const guardTipR = new THREE.Mesh(guardTipGeo, goldMat);
  guardTipR.position.set(0.31, -0.26, 0);
  guardTipR.rotation.z = -Math.PI / 2 + 0.18;

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.28, 10), gripMat);
  grip.position.y = -0.46;

  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.082, 0), goldMat);
  pommel.position.y = -0.63;

  const flameHalo = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.028, 10, 28), haloMat);
  flameHalo.position.y = 0.18;
  flameHalo.rotation.x = Math.PI * 0.16;

  const flameCore = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.44, 24),
    new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  flameCore.position.y = 0.18;

  const swordTilt = new THREE.Group();
  swordTilt.rotation.z = -0.22;
  swordTilt.add(blade, fuller, guardBar, guardTipL, guardTipR, grip, pommel);

  group.add(swordTilt, flameHalo, flameCore);
  return flameHalo;
}

function buildAegisShield(group: THREE.Group, accentMat: THREE.MeshStandardMaterial): THREE.Object3D {
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    metalness: 0.94,
    roughness: 0.2,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.78,
    roughness: 0.34,
  });
  const crestMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    metalness: 0.45,
    roughness: 0.18,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.85,
  });

  const rimGeo = new THREE.ExtrudeGeometry(createShieldShape(0.78, 0.96), {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  rimGeo.center();
  const rim = new THREE.Mesh(rimGeo, rimMat);

  const innerGeo = new THREE.ExtrudeGeometry(createShieldShape(0.64, 0.8), {
    depth: 0.125,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  innerGeo.center();
  const plate = new THREE.Mesh(innerGeo, plateMat);

  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.62, 0.165), accentMat);
  crossV.position.y = 0.02;
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.085, 0.165), accentMat);
  crossH.position.y = 0.1;

  const crestGemGeo = new THREE.OctahedronGeometry(0.12, 0);
  const gemFront = new THREE.Mesh(crestGemGeo, crestMat);
  gemFront.position.set(0, 0.1, 0.095);
  gemFront.scale.set(0.88, 1.15, 0.55);

  const gemBack = new THREE.Mesh(crestGemGeo, crestMat);
  gemBack.position.set(0, 0.1, -0.095);
  gemBack.scale.set(0.88, 1.15, 0.55);

  const auraRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.02, 8, 28),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  auraRing.rotation.x = Math.PI * 0.5;
  auraRing.position.y = -0.34;

  group.add(rim, plate, crossV, crossH, gemFront, gemBack, auraRing);
  return auraRing;
}

function buildHealOrb(group: THREE.Group, accentMat: THREE.MeshStandardMaterial): THREE.Object3D {
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    metalness: 0.25,
    roughness: 0.12,
    emissive: 0x10b981,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.88,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    metalness: 0.9,
    roughness: 0.22,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xa7f3d0,
    transparent: true,
    opacity: 0.9,
  });

  const outerCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), glassMat);
  outerCrystal.scale.set(0.95, 1.12, 0.95);

  const innerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), coreMat);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.1, 8), collarMat);
  collar.position.y = 0.36;

  const stopper = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), accentMat);
  stopper.position.y = 0.47;

  const baseCup = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.08, 0.09, 8), collarMat);
  baseCup.position.y = -0.36;

  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.022, 10, 32),
    new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  orbitRing.rotation.set(Math.PI * 0.34, 0, Math.PI * 0.14);

  group.add(outerCrystal, innerCore, collar, stopper, baseCup, orbitRing);
  return orbitRing;
}

function buildHasteBoots(group: THREE.Group, accentMat: THREE.MeshStandardMaterial): THREE.Object3D {
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    metalness: 0.86,
    roughness: 0.18,
    emissive: 0xeab308,
    emissiveIntensity: 0.48,
  });

  const wingGeo = new THREE.ExtrudeGeometry(createChevronShape(1.0), {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  wingGeo.center();

  const innerWingGeo = new THREE.ExtrudeGeometry(createChevronShape(0.68), {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 1,
  });
  innerWingGeo.center();

  const pair = new THREE.Group();

  const frontChevron = new THREE.Mesh(wingGeo, accentMat);
  frontChevron.position.set(0, 0.14, 0.14);

  const rearChevron = new THREE.Mesh(wingGeo, goldTrimMat);
  rearChevron.position.set(0, -0.1, -0.14);
  rearChevron.scale.set(0.88, 0.88, 1);

  const leftFin = new THREE.Mesh(innerWingGeo, goldTrimMat);
  leftFin.position.set(-0.28, 0.02, 0);
  leftFin.rotation.set(0, 0.42, 0.52);

  const rightFin = new THREE.Mesh(innerWingGeo, goldTrimMat);
  rightFin.position.set(0.28, 0.02, 0);
  rightFin.rotation.set(0, -0.42, -0.52);

  pair.rotation.x = 0.28;
  pair.add(frontChevron, rearChevron, leftFin, rightFin);

  const speedRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.018, 8, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  speedRing.rotation.x = Math.PI * 0.42;

  group.add(pair, speedRing);
  return speedRing;
}

export class PickupMesh {
  readonly root = new THREE.Group();
  private readonly iconGroup = new THREE.Group();
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly secondaryOrbit: THREE.Object3D;
  private readonly itemType: ItemType;

  constructor(item: ItemPickup) {
    this.itemType = item.type;
    const color = colorForItem(item.type);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.78, 0.2, 12),
      new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.75, metalness: 0.3 }),
    );
    pedestal.position.y = 0.1;
    pedestal.receiveShadow = true;
    this.root.add(pedestal);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.66, 0.8, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.21;
    this.root.add(ring);

    this.beamMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.62, 4.2, 12, 1, true), this.beamMat);
    beam.position.y = 2.2;
    this.root.add(beam);

    const accentMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.2,
      metalness: 0.68,
      emissive: color,
      emissiveIntensity: 0.38,
    });

    switch (item.type) {
      case 'flame_blade':
        this.secondaryOrbit = buildFlameBlade(this.iconGroup, accentMat);
        break;
      case 'aegis_shield':
        this.secondaryOrbit = buildAegisShield(this.iconGroup, accentMat);
        break;
      case 'heal_orb':
        this.secondaryOrbit = buildHealOrb(this.iconGroup, accentMat);
        break;
      case 'haste_boots':
        this.secondaryOrbit = buildHasteBoots(this.iconGroup, accentMat);
        break;
      default: {
        const _exhaustive: never = item.type;
        throw new Error(`Unhandled item type: ${String(_exhaustive)}`);
      }
    }

    this.iconGroup.position.y = 1.1;
    this.root.add(this.iconGroup);
    this.root.position.set(item.x, 0, item.z);
  }

  animate(elapsedSec: number): void {
    this.iconGroup.rotation.y = elapsedSec * 2.1;
    this.iconGroup.position.y = 1.08 + Math.sin(elapsedSec * 3.1) * 0.18;
    this.beamMat.opacity = 0.12 + Math.sin(elapsedSec * 3.8) * 0.05;

    switch (this.itemType) {
      case 'flame_blade':
        this.secondaryOrbit.rotation.z = elapsedSec * 2.4;
        break;
      case 'aegis_shield':
        this.secondaryOrbit.rotation.z = -elapsedSec * 1.6;
        break;
      case 'heal_orb':
        this.secondaryOrbit.rotation.z = elapsedSec * 2.8;
        this.secondaryOrbit.rotation.y = elapsedSec * 1.2;
        break;
      case 'haste_boots':
        this.secondaryOrbit.rotation.z = elapsedSec * 3.2;
        break;
      default: {
        const _exhaustive: never = this.itemType;
        throw new Error(`Unhandled item type: ${String(_exhaustive)}`);
      }
    }
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();

    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry);
        if (Array.isArray(obj.material)) {
          for (const mat of obj.material) {
            materials.add(mat);
          }
        } else {
          materials.add(obj.material);
        }
      }
    });

    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
  }
}
