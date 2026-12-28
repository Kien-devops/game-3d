import * as THREE from 'three';
import {
  SWORD_ACTIVE_MS,
  SWORD_ARC_RAD,
  SWORD_RANGE,
  SWORD_RECOVERY_MS,
  SWORD_WINDUP_MS,
  type PlayerState,
} from '@blade-arena/shared';

export class FighterMesh {
  readonly root = new THREE.Group();
  private readonly armorMat: THREE.MeshStandardMaterial;
  private readonly accentMat: THREE.MeshStandardMaterial;
  private readonly bladeMat: THREE.MeshStandardMaterial;
  private readonly bodyGroup = new THREE.Group();
  private readonly swordPivot = new THREE.Group();
  private readonly shieldGroup = new THREE.Group();
  private readonly shieldDome: THREE.Mesh;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private readonly cape: THREE.Mesh;
  private readonly flameRing: THREE.Mesh;
  private readonly hasteRing: THREE.Mesh;
  private readonly stunRing: THREE.Mesh;
  private readonly rangeArc: THREE.Mesh | null = null;

  private readonly baseArmorHex = 0x27272a;
  private readonly accentHex: number;
  private displayX = 0;
  private displayZ = 0;
  private displayFacing = 0;
  private initialized = false;
  private walkPhase = 0;

  constructor(isLocal: boolean) {
    this.accentHex = isLocal ? 0x10b981 : 0xe11d48;

    // Contact shadow
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.82, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42 }),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.03;
    this.root.add(shadowDisc);

    // Subtle sword reach arc & facing reticle for local player
    if (isLocal) {
      const arcGeo = new THREE.RingGeometry(
        SWORD_RANGE - 0.14,
        SWORD_RANGE,
        24,
        1,
        -SWORD_ARC_RAD / 2,
        SWORD_ARC_RAD,
      );
      arcGeo.rotateX(-Math.PI / 2);
      arcGeo.rotateY(-Math.PI / 2);
      this.rangeArc = new THREE.Mesh(
        arcGeo,
        new THREE.MeshBasicMaterial({
          color: 0x10b981,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        }),
      );
      this.rangeArc.position.y = 0.05;
      this.root.add(this.rangeArc);
    }

    this.armorMat = new THREE.MeshStandardMaterial({
      color: this.baseArmorHex,
      roughness: 0.38,
      metalness: 0.72,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: this.accentHex,
      roughness: 0.4,
      metalness: 0.35,
    });

    this.root.add(this.bodyGroup);

    // Legs (articulated stride)
    const legGeo = new THREE.BoxGeometry(0.24, 0.62, 0.28);
    this.leftLeg = new THREE.Mesh(legGeo, this.armorMat);
    this.leftLeg.position.set(-0.2, 0.36, 0);
    this.leftLeg.castShadow = true;
    this.rightLeg = new THREE.Mesh(legGeo, this.armorMat);
    this.rightLeg.position.set(0.2, 0.36, 0);
    this.rightLeg.castShadow = true;
    this.bodyGroup.add(this.leftLeg, this.rightLeg);

    // Cuirass torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.86, 0.48), this.armorMat);
    torso.position.y = 1.05;
    torso.castShadow = true;
    this.bodyGroup.add(torso);

    // Chest emblem / tabard
    const tabard = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.92, 0.52), this.accentMat);
    tabard.position.y = 0.94;
    this.bodyGroup.add(tabard);

    // Belt
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.14, 0.54),
      new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.35, metalness: 0.85 }),
    );
    belt.position.y = 0.68;
    this.bodyGroup.add(belt);

    // Shoulder pauldrons
    const pauldronGeo = new THREE.SphereGeometry(0.26, 12, 10);
    const leftPauldron = new THREE.Mesh(pauldronGeo, this.armorMat);
    leftPauldron.position.set(-0.5, 1.38, 0);
    leftPauldron.scale.set(1, 0.82, 1.15);
    leftPauldron.castShadow = true;
    const rightPauldron = new THREE.Mesh(pauldronGeo, this.armorMat);
    rightPauldron.position.set(0.5, 1.38, 0);
    rightPauldron.scale.set(1, 0.82, 1.15);
    rightPauldron.castShadow = true;
    this.bodyGroup.add(leftPauldron, rightPauldron);

    // Cape
    this.cape = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.98, 0.06),
      this.accentMat,
    );
    this.cape.position.set(0, 0.98, -0.32);
    this.cape.rotation.x = 0.14;
    this.cape.castShadow = true;
    this.bodyGroup.add(this.cape);

    // Sculpted knight helmet
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.48), this.armorMat);
    helmet.position.set(0, 1.72, 0.04);
    helmet.castShadow = true;
    this.bodyGroup.add(helmet);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.1, 0.08),
      new THREE.MeshBasicMaterial({ color: this.accentHex }),
    );
    visor.position.set(0, 1.72, 0.27);
    this.bodyGroup.add(visor);

    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.6), this.accentMat);
    crest.position.set(0, 1.98, -0.04);
    crest.castShadow = true;
    this.bodyGroup.add(crest);

    // Sword arm & detailed longsword
    this.swordPivot.position.set(0.54, 1.2, 0.1);
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.36, 8),
      new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.7 }),
    );
    grip.rotation.x = Math.PI / 2;
    grip.position.z = 0.18;

    const pommel = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.25, metalness: 0.9 }),
    );
    pommel.position.z = 0;

    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.09, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.25, metalness: 0.92 }),
    );
    guard.position.z = 0.36;

    this.bladeMat = new THREE.MeshStandardMaterial({
      color: 0xf4f4f5,
      roughness: 0.16,
      metalness: 0.95,
      emissive: 0x000000,
    });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 1.9), this.bladeMat);
    blade.position.z = 1.34;
    blade.castShadow = true;

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.34, 4), this.bladeMat);
    tip.rotation.x = Math.PI / 2;
    tip.rotation.y = Math.PI / 4;
    tip.position.z = 2.42;
    this.swordPivot.add(pommel, grip, guard, blade, tip);
    this.bodyGroup.add(this.swordPivot);

    // Shield arm & heater shield
    this.shieldGroup.position.set(-0.56, 1.12, 0.32);
    const shieldPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.9, 0.68),
      new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.32, metalness: 0.85 }),
    );
    const shieldFace = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.66, 0.48), this.accentMat);
    this.shieldGroup.add(shieldPlate, shieldFace);
    this.bodyGroup.add(this.shieldGroup);

    // Energy shield dome when Aegis Shield is active
    this.shieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(1.12, 20, 14),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.18,
        wireframe: true,
      }),
    );
    this.shieldDome.position.y = 1.1;
    this.shieldDome.visible = false;
    this.root.add(this.shieldDome);

    // Buff rings
    this.flameRing = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.04, 28),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.88 }),
    );
    this.flameRing.rotation.x = -Math.PI / 2;
    this.flameRing.position.y = 0.05;
    this.flameRing.visible = false;
    this.root.add(this.flameRing);

    this.hasteRing = new THREE.Mesh(
      new THREE.RingGeometry(1.06, 1.18, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.78 }),
    );
    this.hasteRing.rotation.x = -Math.PI / 2;
    this.hasteRing.position.y = 0.04;
    this.hasteRing.visible = false;
    this.root.add(this.hasteRing);

    this.stunRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.045, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    this.stunRing.rotation.x = Math.PI / 2;
    this.stunRing.position.y = 2.24;
    this.stunRing.visible = false;
    this.root.add(this.stunRing);
  }

  update(
    state: PlayerState,
    dtSec: number,
    overridePos?: { x: number; z: number; facing: number; speed: number },
  ): void {
    const tx = overridePos ? overridePos.x : state.x;
    const tz = overridePos ? overridePos.z : state.z;
    const tf = overridePos ? overridePos.facing : state.facing;

    if (!this.initialized) {
      this.displayX = tx;
      this.displayZ = tz;
      this.displayFacing = tf;
      this.initialized = true;
    } else {
      const rate = overridePos ? 32 : 16;
      const lerp = 1 - Math.exp(-rate * dtSec);
      this.displayX += (tx - this.displayX) * lerp;
      this.displayZ += (tz - this.displayZ) * lerp;
      let angleDiff = tf - this.displayFacing;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.displayFacing += angleDiff * lerp;
    }

    this.root.position.set(this.displayX, 0, this.displayZ);
    this.root.rotation.y = this.displayFacing;

    // Animated leg stride + cape sway
    const speed = overridePos ? overridePos.speed : Math.hypot(state.vx, state.vz);
    if (speed > 0.35 && !state.dashing) {
      this.walkPhase += dtSec * Math.min(14, speed * 1.45);
      this.leftLeg.rotation.x = Math.sin(this.walkPhase) * 0.55;
      this.rightLeg.rotation.x = -Math.sin(this.walkPhase) * 0.55;
      this.bodyGroup.position.y = Math.abs(Math.cos(this.walkPhase)) * 0.08;
      this.cape.rotation.x = 0.28 + Math.min(0.45, speed * 0.04);
    } else if (state.dashing) {
      this.leftLeg.rotation.x = -0.35;
      this.rightLeg.rotation.x = 0.45;
      this.bodyGroup.position.y = 0.12;
      this.cape.rotation.x = 0.85;
    } else {
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
      this.bodyGroup.position.y *= 0.85;
      this.cape.rotation.x = 0.14;
    }

    // Hit flash
    this.armorMat.color.setHex(state.hitFlashMs > 0 ? 0xfafafa : this.baseArmorHex);

    // Flame blade glow
    if (state.buffs.flameBladeMs > 0) {
      this.bladeMat.color.setHex(0xfde68a);
      this.bladeMat.emissive.setHex(0xd97706);
      this.flameRing.visible = true;
    } else {
      this.bladeMat.color.setHex(0xf4f4f5);
      this.bladeMat.emissive.setHex(0x000000);
      this.flameRing.visible = false;
    }

    this.hasteRing.visible = state.buffs.hasteMs > 0;
    this.shieldDome.visible = state.shield > 0;
    this.shieldDome.rotation.y += dtSec * 0.8;
    this.stunRing.visible = state.stunTimerMs > 0;
    this.stunRing.rotation.z += dtSec * 4;

    // Guard / shield pose
    if (state.guarding) {
      this.shieldGroup.position.set(-0.22, 1.18, 0.72);
      this.shieldGroup.rotation.y = Math.PI * 0.46;
      this.swordPivot.rotation.set(-0.4, 0.55, 0);
    } else {
      this.shieldGroup.position.set(-0.56, 1.12, 0.3);
      this.shieldGroup.rotation.y = Math.PI * 0.12;
      this.swordPivot.rotation.set(0, -0.22, 0);
    }

    // 3-hit combo sword swing animations
    if (state.attacking) {
      const total = SWORD_WINDUP_MS + SWORD_ACTIVE_MS + SWORD_RECOVERY_MS;
      const elapsed = total - state.attackTimerMs;
      const flip = state.comboStep === 2 ? -1 : 1;
      const extraSweep = state.comboStep === 3 ? 0.55 : 0;

      if (elapsed < SWORD_WINDUP_MS) {
        const t = elapsed / SWORD_WINDUP_MS;
        this.swordPivot.rotation.y = (-0.25 - t * (1.2 + extraSweep)) * flip;
        this.swordPivot.rotation.x = state.comboStep === 3 ? -t * 0.45 : 0;
      } else if (elapsed < SWORD_WINDUP_MS + SWORD_ACTIVE_MS) {
        const t = (elapsed - SWORD_WINDUP_MS) / SWORD_ACTIVE_MS;
        this.swordPivot.rotation.y = (-1.45 - extraSweep + t * (2.9 + extraSweep * 2)) * flip;
        this.swordPivot.rotation.x = state.comboStep === 3 ? 0.2 : 0;
      } else {
        const t = (elapsed - SWORD_WINDUP_MS - SWORD_ACTIVE_MS) / SWORD_RECOVERY_MS;
        this.swordPivot.rotation.y = (1.45 + extraSweep) * (1 - t) * flip;
        this.swordPivot.rotation.x = 0;
      }
    }
  }

  dispose(): void {
    this.armorMat.dispose();
    this.accentMat.dispose();
    this.bladeMat.dispose();
  }
}
