import * as THREE from 'three';

const SLASH_POOL_SIZE = 6;
const SPARK_POOL_SIZE = 24;

interface SlashSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  dir: number;
  baseOpacity: number;
  baseScale: number;
}

interface SparkSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseOpacity: number;
  baseScale: number;
}

export class VfxSystem {
  private readonly scene: THREE.Scene;
  private readonly slashPool: SlashSlot[] = [];
  private readonly sparkPool: SparkSlot[] = [];
  private readonly slashGeo = new THREE.RingGeometry(1.15, 2.95, 20, 1, -Math.PI * 0.42, Math.PI * 0.84);
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private nextSlashCursor = 0;
  private nextSparkCursor = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.slashGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < SLASH_POOL_SIZE; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.slashGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.slashPool.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.22,
        dir: 1,
        baseOpacity: 0.78,
        baseScale: 1,
      });
    }

    for (let i = 0; i < SPARK_POOL_SIZE; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparkPool.push({
        mesh,
        mat,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.3,
        baseOpacity: 1,
        baseScale: 1,
      });
    }
  }

  private acquireSlash(): SlashSlot {
    for (let i = 0; i < SLASH_POOL_SIZE; i += 1) {
      const idx = (this.nextSlashCursor + i) % SLASH_POOL_SIZE;
      const slot = this.slashPool[idx]!;
      if (!slot.active) {
        this.nextSlashCursor = (idx + 1) % SLASH_POOL_SIZE;
        return slot;
      }
    }
    const recycled = this.slashPool[this.nextSlashCursor]!;
    this.nextSlashCursor = (this.nextSlashCursor + 1) % SLASH_POOL_SIZE;
    return recycled;
  }

  private acquireSpark(): SparkSlot {
    for (let i = 0; i < SPARK_POOL_SIZE; i += 1) {
      const idx = (this.nextSparkCursor + i) % SPARK_POOL_SIZE;
      const slot = this.sparkPool[idx]!;
      if (!slot.active) {
        this.nextSparkCursor = (idx + 1) % SPARK_POOL_SIZE;
        return slot;
      }
    }
    const recycled = this.sparkPool[this.nextSparkCursor]!;
    this.nextSparkCursor = (this.nextSparkCursor + 1) % SPARK_POOL_SIZE;
    return recycled;
  }

  spawnSlash(x: number, z: number, facing: number, color: number, comboStep: number): void {
    const slot = this.acquireSlash();
    const baseOpacity = comboStep === 3 ? 0.92 : 0.78;
    const baseScale = comboStep === 3 ? 1.18 : 1.0;

    slot.mat.color.setHex(color);
    slot.mat.opacity = baseOpacity;
    slot.mesh.position.set(x, 1.08, z);
    slot.mesh.rotation.set(0, facing - Math.PI / 2, 0);
    slot.mesh.scale.set(baseScale, 1, baseScale);
    slot.mesh.visible = true;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.22;
    slot.dir = comboStep === 2 ? -1 : 1;
    slot.baseOpacity = baseOpacity;
    slot.baseScale = baseScale;
  }

  spawnSparks(x: number, z: number, color: number, count: number, speed = 7.5): void {
    const clampedCount = Math.min(count, SPARK_POOL_SIZE);
    for (let i = 0; i < clampedCount; i += 1) {
      const slot = this.acquireSpark();
      slot.mat.color.setHex(color);
      slot.mat.opacity = 1;
      slot.mesh.position.set(x, 1.1 + (Math.random() - 0.5) * 0.5, z);
      slot.mesh.rotation.set(0, 0, 0);
      slot.mesh.scale.setScalar(1);
      slot.mesh.visible = true;

      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.7);
      slot.active = true;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = 2.2 + Math.random() * 4.5;
      slot.vz = Math.sin(angle) * spd;
      slot.life = 0;
      slot.maxLife = 0.28 + Math.random() * 0.2;
      slot.baseOpacity = 1;
      slot.baseScale = 1;
    }
  }

  spawnDust(x: number, z: number, count = 6): void {
    const clampedCount = Math.min(count, SPARK_POOL_SIZE);
    for (let i = 0; i < clampedCount; i += 1) {
      const slot = this.acquireSpark();
      slot.mat.color.setHex(0xa1a1aa);
      slot.mat.opacity = 0.55;
      slot.mesh.position.set(x + (Math.random() - 0.5) * 0.6, 0.22, z + (Math.random() - 0.5) * 0.6);
      slot.mesh.rotation.set(0, 0, 0);
      slot.mesh.scale.setScalar(1.35);
      slot.mesh.visible = true;

      const angle = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 2.2;
      slot.active = true;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = 0.8 + Math.random() * 1.6;
      slot.vz = Math.sin(angle) * spd;
      slot.life = 0;
      slot.maxLife = 0.34;
      slot.baseOpacity = 0.55;
      slot.baseScale = 1.35;
    }
  }

  update(dtSec: number): void {
    for (let i = 0; i < SLASH_POOL_SIZE; i += 1) {
      const s = this.slashPool[i]!;
      if (!s.active) continue;
      s.life += dtSec;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        s.mat.opacity = (1 - t) * s.baseOpacity;
        s.mesh.rotation.y += s.dir * dtSec * 5.2;
        const grow = s.baseScale * (1 + t * 0.16);
        s.mesh.scale.set(grow, 1, grow);
      }
    }

    for (let i = 0; i < SPARK_POOL_SIZE; i += 1) {
      const p = this.sparkPool[i]!;
      if (!p.active) continue;
      p.life += dtSec;
      const t = p.life / p.maxLife;
      if (t >= 1) {
        p.active = false;
        p.mesh.visible = false;
      } else {
        p.vy -= 14 * dtSec;
        p.mesh.position.x += p.vx * dtSec;
        p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dtSec);
        p.mesh.position.z += p.vz * dtSec;
        p.mesh.rotation.x += dtSec * 8;
        p.mesh.rotation.y += dtSec * 6;
        p.mat.opacity = (1 - t) * p.baseOpacity;
        const sc = p.baseScale * (1 - t * 0.65);
        p.mesh.scale.setScalar(sc);
      }
    }
  }

  dispose(): void {
    for (const s of this.slashPool) {
      this.scene.remove(s.mesh);
      s.mat.dispose();
    }
    for (const p of this.sparkPool) {
      this.scene.remove(p.mesh);
      p.mat.dispose();
    }
    this.slashPool.length = 0;
    this.sparkPool.length = 0;
    this.slashGeo.dispose();
    this.sparkGeo.dispose();
  }
}
