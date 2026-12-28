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
  private readonly icon: THREE.Mesh;

  constructor(item: ItemPickup) {
    const color = colorForItem(item.type);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.72, 0.16, 16),
      new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.7 }),
    );
    pedestal.position.y = 0.08;
    this.root.add(pedestal);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.74, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.17;
    this.root.add(ring);

    const iconMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.25,
      metalness: 0.45,
      emissive: color,
      emissiveIntensity: 0.25,
    });

    let geometry: THREE.BufferGeometry;
    switch (item.type) {
      case 'flame_blade':
        geometry = new THREE.OctahedronGeometry(0.42, 0);
        break;
      case 'aegis_shield':
        geometry = new THREE.BoxGeometry(0.56, 0.68, 0.18);
        break;
      case 'heal_orb':
        geometry = new THREE.SphereGeometry(0.36, 16, 12);
        break;
      case 'haste_boots':
        geometry = new THREE.ConeGeometry(0.34, 0.66, 6);
        break;
      default: {
        const _exhaustive: never = item.type;
        throw new Error(`Unhandled item type: ${String(_exhaustive)}`);
      }
    }

    this.icon = new THREE.Mesh(geometry, iconMat);
    this.icon.position.y = 0.95;
    this.icon.castShadow = true;
    this.root.add(this.icon);

    this.root.position.set(item.x, 0, item.z);
  }

  animate(elapsedSec: number): void {
    this.icon.rotation.y = elapsedSec * 2.1;
    this.icon.position.y = 0.92 + Math.sin(elapsedSec * 3.2) * 0.16;
  }
}
