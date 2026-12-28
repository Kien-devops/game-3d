import * as THREE from 'three';
import {
  SWORD_ACTIVE_MS,
  SWORD_RECOVERY_MS,
  SWORD_WINDUP_MS,
  type PlayerState,
} from '@blade-arena/shared';

export class FighterMesh {
  readonly root = new THREE.Group();
  private readonly torsoMat: THREE.MeshStandardMaterial;
  private readonly bladeMat: THREE.MeshStandardMaterial;
  private readonly swordPivot = new THREE.Group();
  private readonly shieldMesh: THREE.Mesh;
  private readonly flameRing: THREE.Mesh;
  private readonly hasteRing: THREE.Mesh;
  private readonly stunRing: THREE.Mesh;
  private readonly baseColor: number;
  private displayX = 0;
  private displayZ = 0;
  private displayFacing = 0;
  private initialized = false;

  constructor(isLocal: boolean) {
    this.baseColor = isLocal ? 0x10b981 : 0xe11d48;

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.75, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.03;
    this.root.add(shadowDisc);

    this.torsoMat = new THREE.MeshStandardMaterial({
      color: this.baseColor,
      roughness: 0.45,
      metalness: 0.25,
    });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.88, 6, 12), this.torsoMat);
    torso.position.y = 0.92;
    torso.castShadow = true;
    this.root.add(torso);

    const visorMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.3, metalness: 0.7 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.46), visorMat);
    head.position.set(0, 1.62, 0.08);
    head.castShadow = true;
    this.root.add(head);

    const crest = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.22, 0.56),
      new THREE.MeshStandardMaterial({ color: this.baseColor, roughness: 0.4 }),
    );
    crest.position.set(0, 1.88, -0.02);
    this.root.add(crest);

    // Sword arm pivot
    this.swordPivot.position.set(0.48, 1.15, 0.12);
    const hilt = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.5, metalness: 0.8 }),
    );
    hilt.position.z = 0.18;
    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.08, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.3, metalness: 0.85 }),
    );
    guard.position.z = 0.38;

    this.bladeMat = new THREE.MeshStandardMaterial({
      color: 0xe4e4e7,
      roughness: 0.2,
      metalness: 0.9,
      emissive: 0x000000,
    });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.95), this.bladeMat);
    blade.position.z = 1.38;
    blade.castShadow = true;
    this.swordPivot.add(hilt, guard, blade);
    this.root.add(this.swordPivot);

    // Shield arm
    this.shieldMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.95, 0.72),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.3,
        metalness: 0.6,
        transparent: true,
        opacity: 0.88,
      }),
    );
    this.shieldMesh.position.set(-0.56, 1.1, 0.38);
    this.shieldMesh.rotation.y = Math.PI * 0.12;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    // Buff rings on ground
    this.flameRing = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 0.98, 28),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    this.flameRing.rotation.x = -Math.PI / 2;
    this.flameRing.position.y = 0.05;
    this.flameRing.visible = false;
    this.root.add(this.flameRing);

    this.hasteRing = new THREE.Mesh(
      new THREE.RingGeometry(1.02, 1.12, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
    );
    this.hasteRing.rotation.x = -Math.PI / 2;
    this.hasteRing.position.y = 0.04;
    this.hasteRing.visible = false;
    this.root.add(this.hasteRing);

    this.stunRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.04, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    this.stunRing.rotation.x = Math.PI / 2;
    this.stunRing.position.y = 2.15;
    this.stunRing.visible = false;
    this.root.add(this.stunRing);
  }

  update(state: PlayerState, dtSec: number): void {
    if (!this.initialized) {
      this.displayX = state.x;
      this.displayZ = state.z;
      this.displayFacing = state.facing;
      this.initialized = true;
    } else {
      const lerp = 1 - Math.exp(-18 * dtSec);
      this.displayX += (state.x - this.displayX) * lerp;
      this.displayZ += (state.z - this.displayZ) * lerp;
      let angleDiff = state.facing - this.displayFacing;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.displayFacing += angleDiff * lerp;
    }

    this.root.position.set(this.displayX, 0, this.displayZ);
    this.root.rotation.y = this.displayFacing;

    // Hit flash
    this.torsoMat.color.setHex(state.hitFlashMs > 0 ? 0xffffff : this.baseColor);

    // Flame blade glow
    if (state.buffs.flameBladeMs > 0) {
      this.bladeMat.color.setHex(0xfde68a);
      this.bladeMat.emissive.setHex(0xd97706);
      this.flameRing.visible = true;
    } else {
      this.bladeMat.color.setHex(0xe4e4e7);
      this.bladeMat.emissive.setHex(0x000000);
      this.flameRing.visible = false;
    }

    this.hasteRing.visible = state.buffs.hasteMs > 0;
    this.stunRing.visible = state.stunTimerMs > 0;

    // Guard / shield pose
    this.shieldMesh.visible = state.guarding || state.shield > 0;
    if (state.guarding) {
      this.shieldMesh.position.set(-0.22, 1.15, 0.72);
      this.shieldMesh.rotation.y = Math.PI * 0.45;
      this.swordPivot.rotation.set(-0.35, 0.45, 0);
    } else {
      this.shieldMesh.position.set(-0.56, 1.1, 0.25);
      this.shieldMesh.rotation.y = Math.PI * 0.12;
      this.swordPivot.rotation.set(0, -0.18, 0);
    }

    // Sword swing animation
    if (state.attacking) {
      const total = SWORD_WINDUP_MS + SWORD_ACTIVE_MS + SWORD_RECOVERY_MS;
      const elapsed = total - state.attackTimerMs;
      if (elapsed < SWORD_WINDUP_MS) {
        const t = elapsed / SWORD_WINDUP_MS;
        this.swordPivot.rotation.y = -0.2 - t * 1.15;
      } else if (elapsed < SWORD_WINDUP_MS + SWORD_ACTIVE_MS) {
        const t = (elapsed - SWORD_WINDUP_MS) / SWORD_ACTIVE_MS;
        this.swordPivot.rotation.y = -1.35 + t * 2.75;
      } else {
        const t = (elapsed - SWORD_WINDUP_MS - SWORD_ACTIVE_MS) / SWORD_RECOVERY_MS;
        this.swordPivot.rotation.y = 1.4 - t * 1.58;
      }
    }
  }

  dispose(): void {
    this.torsoMat.dispose();
    this.bladeMat.dispose();
  }
}
