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

export class PickupMesh {
  readonly root = new THREE.Group();
  private readonly iconGroup = new THREE.Group();
  private readonly beamMat: THREE.MeshBasicMaterial;

  constructor(item: ItemPickup) {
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

    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.2,
      metalness: 0.65,
      emissive: color,
      emissiveIntensity: 0.35,
    });

    switch (item.type) {
      case 'flame_blade': {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.07), mat);
        const guard = new THREE.Mesh(
          new THREE.BoxGeometry(0.56, 0.1, 0.1),
          new THREE.MeshStandardMaterial({ color: 0xe4e4e7, metalness: 0.9, roughness: 0.2 }),
        );
        guard.position.y = -0.32;
        const grip = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8),
          new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.7 }),
        );
        grip.position.y = -0.52;
        this.iconGroup.add(blade, guard, grip);
        break;
      }
      case 'aegis_shield': {
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.78, 0.14), mat);
        const rim = new THREE.Mesh(
          new THREE.BoxGeometry(0.72, 0.86, 0.08),
          new THREE.MeshStandardMaterial({ color: 0xe4e4e7, metalness: 0.9, roughness: 0.25 }),
        );
        this.iconGroup.add(rim, shield);
        break;
      }
      case 'heal_orb': {
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 1), mat);
        this.iconGroup.add(crystal);
        break;
      }
      case 'haste_boots': {
        const wingL = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.64, 4), mat);
        wingL.position.set(-0.2, 0, 0);
        wingL.rotation.z = -0.38;
        const wingR = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.64, 4), mat);
        wingR.position.set(0.2, 0, 0);
        wingR.rotation.z = 0.38;
        this.iconGroup.add(wingL, wingR);
        break;
      }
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
    this.iconGroup.rotation.y = elapsedSec * 2.2;
    this.iconGroup.position.y = 1.05 + Math.sin(elapsedSec * 3.2) * 0.18;
    this.beamMat.opacity = 0.12 + Math.sin(elapsedSec * 3.8) * 0.05;
  }

  dispose(): void {
    this.beamMat.dispose();
  }
}
