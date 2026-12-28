import * as THREE from 'three';

interface ActiveSlash {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  dir: number;
}

interface ActiveSpark {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class VfxSystem {
  private readonly scene: THREE.Scene;
  private readonly slashes: ActiveSlash[] = [];
  private readonly sparks: ActiveSpark[] = [];
  private readonly slashGeo = new THREE.RingGeometry(1.15, 2.95, 20, 1, -Math.PI * 0.42, Math.PI * 0.84);
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.11, 0);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.slashGeo.rotateX(-Math.PI / 2);
  }

  spawnSlash(x: number, z: number, facing: number, color: number, comboStep: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: comboStep === 3 ? 0.92 : 0.78,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.slashGeo, mat);
    mesh.position.set(x, 1.08, z);
    mesh.rotation.y = facing - Math.PI / 2;
    const scale = comboStep === 3 ? 1.18 : 1.0;
    mesh.scale.set(scale, 1, scale);
    this.scene.add(mesh);

    this.slashes.push({
      mesh,
      mat,
      life: 0,
      maxLife: 0.22,
      dir: comboStep === 2 ? -1 : 1,
    });
  }

  spawnSparks(x: number, z: number, color: number, count: number, speed = 7.5): void {
    for (let i = 0; i < count; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(x, 1.1 + (Math.random() - 0.5) * 0.5, z);
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.7);
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        mat,
        vx: Math.cos(angle) * spd,
        vy: 2.2 + Math.random() * 4.5,
        vz: Math.sin(angle) * spd,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.2,
      });
    }
  }

  spawnDust(x: number, z: number, count = 6): void {
    for (let i = 0; i < count; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xa1a1aa, transparent: true, opacity: 0.55 });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(x + (Math.random() - 0.5) * 0.6, 0.22, z + (Math.random() - 0.5) * 0.6);
      mesh.scale.setScalar(1.35);
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 2.2;
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        mat,
        vx: Math.cos(angle) * spd,
        vy: 0.8 + Math.random() * 1.6,
        vz: Math.sin(angle) * spd,
        life: 0,
        maxLife: 0.34,
      });
    }
  }

  update(dtSec: number): void {
    for (let i = this.slashes.length - 1; i >= 0; i -= 1) {
      const s = this.slashes[i]!;
      s.life += dtSec;
      const t = s.life / s.maxLife;
      if (t >= 1) {
        this.scene.remove(s.mesh);
        s.mat.dispose();
        this.slashes.splice(i, 1);
      } else {
        s.mat.opacity = (1 - t) * 0.85;
        s.mesh.rotation.y += s.dir * dtSec * 5.2;
        const grow = 1 + t * 0.16;
        s.mesh.scale.set(grow, 1, grow);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const p = this.sparks[i]!;
      p.life += dtSec;
      const t = p.life / p.maxLife;
      if (t >= 1) {
        this.scene.remove(p.mesh);
        p.mat.dispose();
        this.sparks.splice(i, 1);
      } else {
        p.vy -= 14 * dtSec;
        p.mesh.position.x += p.vx * dtSec;
        p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dtSec);
        p.mesh.position.z += p.vz * dtSec;
        p.mesh.rotation.x += dtSec * 8;
        p.mesh.rotation.y += dtSec * 6;
        p.mat.opacity = 1 - t;
        const sc = 1 - t * 0.65;
        p.mesh.scale.setScalar(sc);
      }
    }
  }

  dispose(): void {
    for (const s of this.slashes) {
      this.scene.remove(s.mesh);
      s.mat.dispose();
    }
    for (const p of this.sparks) {
      this.scene.remove(p.mesh);
      p.mat.dispose();
    }
    this.slashes.length = 0;
    this.sparks.length = 0;
    this.slashGeo.dispose();
    this.sparkGeo.dispose();
  }
}
