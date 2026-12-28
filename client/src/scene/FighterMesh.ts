import * as THREE from 'three';
import { SWORD_ARC_RAD, SWORD_RANGE, type PlayerState } from '@blade-arena/shared';
import { ModelCache, type FighterModelKind } from './ModelCache';

type AnimKey =
  | 'idle'
  | 'run'
  | 'guard'
  | 'attack1'
  | 'attack2'
  | 'attack3'
  | 'dash'
  | 'hit'
  | 'death';

const ANIM_CLIP_NAMES: Record<AnimKey, readonly string[]> = {
  idle: ['Idle'],
  run: ['Running_A'],
  guard: ['Blocking', 'Block'],
  attack1: ['1H_Melee_Attack_Slice_Diagonal'],
  attack2: ['1H_Melee_Attack_Slice_Horizontal'],
  attack3: ['1H_Melee_Attack_Chop'],
  dash: ['Dodge_Forward'],
  hit: ['Hit_A'],
  death: ['Death_A'],
};

const ONE_SHOT_KEYS: ReadonlySet<AnimKey> = new Set([
  'attack1',
  'attack2',
  'attack3',
  'dash',
  'hit',
  'death',
]);

const MODEL_SCALE = 1.05;
const CROSSFADE_SEC = 0.1;
const ATTACK_TIME_SCALE = 1.35;
const FLAME_EMISSIVE_HEX = 0xd97706;
const FLAME_EMISSIVE_INTENSITY = 0.85;

export class FighterMesh {
  readonly root = new THREE.Group();

  private readonly kind: FighterModelKind;
  private readonly accentHex: number;
  private readonly baseArmorHex = 0x27272a;

  // Fallback placeholder shown only until the KayKit GLB finishes loading
  private readonly placeholderGroup = new THREE.Group();
  private readonly placeholderArmorMat: THREE.MeshStandardMaterial;
  private readonly placeholderAccentMat: THREE.MeshStandardMaterial;
  private readonly placeholderBladeMat: THREE.MeshStandardMaterial;

  // Always-present tactical indicators
  private readonly shadowDisc: THREE.Mesh;
  private readonly rangeArc: THREE.Mesh | null = null;
  private readonly shieldDome: THREE.Mesh;
  private readonly flameRing: THREE.Mesh;
  private readonly hasteRing: THREE.Mesh;
  private readonly stunRing: THREE.Mesh;

  // Real KayKit model & animation state
  private modelScene: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<AnimKey, THREE.AnimationAction>();
  private weaponMaterials: THREE.MeshStandardMaterial[] = [];
  private clonedMaterials: THREE.Material[] = [];
  private currentAnim: AnimKey | null = null;
  private unsubscribeCache: (() => void) | null = null;

  private displayX = 0;
  private displayZ = 0;
  private displayFacing = 0;
  private initialized = false;
  private disposed = false;

  // Edge detection for one-shot animations
  private wasAttacking = false;
  private lastComboStep: 0 | 1 | 2 | 3 = 0;
  private lastAttackTimerMs = 0;
  private wasDashing = false;
  private wasHit = false;
  private flameActive = false;

  constructor(isLocal: boolean) {
    this.kind = isLocal ? 'knight' : 'barbarian';
    this.accentHex = isLocal ? 0x10b981 : 0xe11d48;

    // Contact shadow
    this.shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.82, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42 }),
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.03;
    this.root.add(this.shadowDisc);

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

    // Minimal placeholder silhouette while GLB loads
    this.placeholderArmorMat = new THREE.MeshStandardMaterial({
      color: this.baseArmorHex,
      roughness: 0.4,
      metalness: 0.7,
    });
    this.placeholderAccentMat = new THREE.MeshStandardMaterial({
      color: this.accentHex,
      roughness: 0.4,
      metalness: 0.35,
    });
    this.placeholderBladeMat = new THREE.MeshStandardMaterial({
      color: 0xf4f4f5,
      roughness: 0.2,
      metalness: 0.9,
      emissive: 0x000000,
    });

    const torso = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.36, 0.78, 6, 10),
      this.placeholderArmorMat,
    );
    torso.position.y = 0.85;
    torso.castShadow = true;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 10),
      this.placeholderAccentMat,
    );
    head.position.y = 1.62;
    head.castShadow = true;

    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.14, 1.4),
      this.placeholderBladeMat,
    );
    blade.position.set(0.48, 1.05, 0.7);
    blade.castShadow = true;

    this.placeholderGroup.add(torso, head, blade);
    this.root.add(this.placeholderGroup);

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
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
      }),
    );
    this.flameRing.rotation.x = -Math.PI / 2;
    this.flameRing.position.y = 0.05;
    this.flameRing.visible = false;
    this.root.add(this.flameRing);

    this.hasteRing = new THREE.Mesh(
      new THREE.RingGeometry(1.06, 1.18, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      }),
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

    // Attach immediately if cached, otherwise subscribe and kick off preload
    if (!this.tryAttachModel()) {
      this.unsubscribeCache = ModelCache.subscribe((ready) => {
        if (ready && !this.disposed && !this.modelScene) {
          this.tryAttachModel();
        }
      });
      void ModelCache.preloadAll();
    }
  }

  private tryAttachModel(): boolean {
    const cloned = ModelCache.cloneModel(this.kind);
    if (!cloned) {
      return false;
    }

    this.modelScene = cloned.scene;
    this.modelScene.scale.setScalar(MODEL_SCALE);
    this.clonedMaterials = cloned.clonedMaterials;
    this.weaponMaterials = [];

    for (const mat of cloned.clonedMaterials) {
      if (mat instanceof THREE.MeshStandardMaterial) {
        this.weaponMaterials.push(mat);
      }
    }

    this.mixer = new THREE.AnimationMixer(this.modelScene);
    const clipMap = new Map<string, THREE.AnimationClip>();
    for (const clip of cloned.animations) {
      clipMap.set(clip.name, clip);
    }

    const keys = Object.keys(ANIM_CLIP_NAMES) as AnimKey[];
    for (const key of keys) {
      const candidateNames = ANIM_CLIP_NAMES[key];
      let clip: THREE.AnimationClip | undefined;
      for (const name of candidateNames) {
        const found = clipMap.get(name);
        if (found) {
          clip = found;
          break;
        }
      }
      if (!clip) {
        continue;
      }

      const action = this.mixer.clipAction(clip);
      if (ONE_SHOT_KEYS.has(key)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = key === 'death';
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      this.actions.set(key, action);
    }

    this.placeholderGroup.visible = false;
    this.root.add(this.modelScene);
    this.playAnim('idle', false, 1);

    if (this.unsubscribeCache) {
      this.unsubscribeCache();
      this.unsubscribeCache = null;
    }
    return true;
  }

  private playAnim(key: AnimKey, forceRestart: boolean, timeScale: number): void {
    const next = this.actions.get(key);
    if (!next) {
      return;
    }

    if (this.currentAnim === key && !forceRestart) {
      next.timeScale = timeScale;
      return;
    }

    const prev = this.currentAnim ? this.actions.get(this.currentAnim) : null;
    if (prev && prev !== next) {
      prev.fadeOut(CROSSFADE_SEC);
    }

    next.reset();
    next.enabled = true;
    next.timeScale = timeScale;
    next.setEffectiveWeight(1);
    next.fadeIn(CROSSFADE_SEC);
    next.play();
    this.currentAnim = key;
  }

  private updateFlameTint(active: boolean): void {
    if (this.flameActive === active) {
      return;
    }
    this.flameActive = active;

    if (active) {
      this.placeholderBladeMat.color.setHex(0xfde68a);
      this.placeholderBladeMat.emissive.setHex(FLAME_EMISSIVE_HEX);
      this.placeholderBladeMat.emissiveIntensity = FLAME_EMISSIVE_INTENSITY;
      for (const mat of this.weaponMaterials) {
        mat.emissive.setHex(FLAME_EMISSIVE_HEX);
        mat.emissiveIntensity = FLAME_EMISSIVE_INTENSITY;
      }
      this.flameRing.visible = true;
    } else {
      this.placeholderBladeMat.color.setHex(0xf4f4f5);
      this.placeholderBladeMat.emissive.setHex(0x000000);
      this.placeholderBladeMat.emissiveIntensity = 0;
      for (const mat of this.weaponMaterials) {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
      this.flameRing.visible = false;
    }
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

    // Fallback hit flash when placeholder is still active
    if (!this.modelScene) {
      this.placeholderArmorMat.color.setHex(state.hitFlashMs > 0 ? 0xfafafa : this.baseArmorHex);
    }

    // Flame blade emissive tint & tactical rings
    this.updateFlameTint(state.buffs.flameBladeMs > 0);
    this.hasteRing.visible = state.buffs.hasteMs > 0;
    this.shieldDome.visible = state.shield > 0;
    this.shieldDome.rotation.y += dtSec * 0.8;
    this.stunRing.visible = state.stunTimerMs > 0;
    this.stunRing.rotation.z += dtSec * 4;

    if (this.mixer) {
      const speed = overridePos ? overridePos.speed : Math.hypot(state.vx, state.vz);
      const isHit = state.stunTimerMs > 0 || state.hitFlashMs > 0;

      if (state.hp <= 0) {
        this.playAnim('death', false, 1);
      } else if (state.attacking) {
        const attackKey: AnimKey =
          state.comboStep === 2 ? 'attack2' : state.comboStep === 3 ? 'attack3' : 'attack1';
        const isNewSwing =
          !this.wasAttacking ||
          state.comboStep !== this.lastComboStep ||
          state.attackTimerMs > this.lastAttackTimerMs + 50;
        this.playAnim(attackKey, isNewSwing, ATTACK_TIME_SCALE);
      } else if (state.dashing) {
        this.playAnim('dash', !this.wasDashing, 1.35);
      } else if (state.stunTimerMs > 0) {
        this.playAnim('hit', !this.wasHit, 1);
      } else if (state.guarding) {
        this.playAnim('guard', false, 1);
      } else if (state.hitFlashMs > 0 && !this.wasHit) {
        this.playAnim('hit', true, 1.2);
      } else if (speed > 0.35) {
        this.playAnim('run', false, Math.min(1.4, Math.max(0.85, speed * 0.14)));
      } else {
        this.playAnim('idle', false, 1);
      }

      this.wasAttacking = state.attacking;
      this.lastComboStep = state.comboStep;
      this.lastAttackTimerMs = state.attackTimerMs;
      this.wasDashing = state.dashing;
      this.wasHit = isHit;

      this.mixer.update(dtSec);
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.unsubscribeCache) {
      this.unsubscribeCache();
      this.unsubscribeCache = null;
    }

    if (this.mixer) {
      this.mixer.stopAllAction();
      if (this.modelScene) {
        this.mixer.uncacheRoot(this.modelScene);
      }
      this.mixer = null;
    }

    for (const mat of this.clonedMaterials) {
      mat.dispose();
    }
    this.clonedMaterials = [];
    this.weaponMaterials = [];
    this.actions.clear();

    this.placeholderArmorMat.dispose();
    this.placeholderAccentMat.dispose();
    this.placeholderBladeMat.dispose();
    this.placeholderGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });

    const indicators: THREE.Mesh[] = [
      this.shadowDisc,
      this.shieldDome,
      this.flameRing,
      this.hasteRing,
      this.stunRing,
    ];
    if (this.rangeArc) {
      indicators.push(this.rangeArc);
    }
    for (const mesh of indicators) {
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) m.dispose();
      } else {
        mesh.material.dispose();
      }
    }
  }
}
