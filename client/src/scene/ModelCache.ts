import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';

export type FighterModelKind = 'knight' | 'barbarian';

export interface ClonedFighterModel {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  weaponMeshes: THREE.Mesh[];
  clonedMaterials: THREE.Material[];
}

interface ModelConfig {
  url: string;
  hideNames: ReadonlySet<string>;
  showNames: ReadonlySet<string>;
  weaponNames: ReadonlySet<string>;
}

const MODEL_CONFIGS: Record<FighterModelKind, ModelConfig> = {
  knight: {
    url: '/models/Knight.glb',
    hideNames: new Set([
      '1H_Sword_Offhand',
      '2H_Sword',
      'Rectangle_Shield',
      'Round_Shield',
      'Spike_Shield',
    ]),
    showNames: new Set(['1H_Sword', 'Badge_Shield']),
    weaponNames: new Set(['1H_Sword']),
  },
  barbarian: {
    url: '/models/Barbarian.glb',
    hideNames: new Set(['1H_Axe_Offhand', '2H_Axe', 'Mug']),
    showNames: new Set(['1H_Axe', 'Barbarian_Round_Shield']),
    weaponNames: new Set(['1H_Axe']),
  },
};

function isMesh(obj: THREE.Object3D): obj is THREE.Mesh {
  return obj instanceof THREE.Mesh;
}

class ModelCacheStore {
  private readonly loader = new GLTFLoader();
  private readonly templates = new Map<FighterModelKind, GLTF>();
  private readonly listeners = new Set<(ready: boolean) => void>();
  private preloadPromise: Promise<boolean> | null = null;
  private ready = false;

  isReady(): boolean {
    return this.ready;
  }

  subscribe(cb: (ready: boolean) => void): () => void {
    this.listeners.add(cb);
    if (this.ready) {
      cb(true);
    }
    return () => {
      this.listeners.delete(cb);
    };
  }

  preloadAll(): Promise<boolean> {
    if (this.ready) {
      return Promise.resolve(true);
    }
    if (this.preloadPromise) {
      return this.preloadPromise;
    }

    const kinds: FighterModelKind[] = ['knight', 'barbarian'];
    this.preloadPromise = Promise.all(
      kinds.map(async (kind) => {
        const config = MODEL_CONFIGS[kind];
        const gltf = await this.loader.loadAsync(config.url);
        this.templates.set(kind, gltf);
      }),
    )
      .then(() => {
        this.ready = true;
        this.notify(true);
        return true;
      })
      .catch((err: unknown) => {
        console.warn('[ModelCache] Failed to preload KayKit models:', err);
        this.preloadPromise = null;
        this.notify(false);
        return false;
      });

    return this.preloadPromise;
  }

  cloneModel(kind: FighterModelKind): ClonedFighterModel | null {
    const gltf = this.templates.get(kind);
    if (!gltf) {
      return null;
    }

    const config = MODEL_CONFIGS[kind];
    const scene = cloneSkeleton(gltf.scene);
    const weaponMeshSet = new Set<THREE.Mesh>();
    const clonedMaterials: THREE.Material[] = [];

    const collectWeaponMeshes = (node: THREE.Object3D): void => {
      node.traverse((desc) => {
        if (isMesh(desc)) {
          weaponMeshSet.add(desc);
        }
      });
    };

    scene.traverse((node) => {
      if (config.hideNames.has(node.name)) {
        node.visible = false;
      } else if (config.showNames.has(node.name)) {
        node.visible = true;
      }

      if (config.weaponNames.has(node.name)) {
        collectWeaponMeshes(node);
      }

      if (isMesh(node)) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });

    const weaponMeshes = Array.from(weaponMeshSet);
    for (const mesh of weaponMeshes) {
      if (Array.isArray(mesh.material)) {
        const clonedArray = mesh.material.map((mat) => {
          const copy = mat.clone();
          clonedMaterials.push(copy);
          return copy;
        });
        mesh.material = clonedArray;
      } else {
        const copy = mesh.material.clone();
        clonedMaterials.push(copy);
        mesh.material = copy;
      }
    }

    return {
      scene,
      animations: gltf.animations,
      weaponMeshes,
      clonedMaterials,
    };
  }

  private notify(ready: boolean): void {
    for (const listener of this.listeners) {
      listener(ready);
    }
  }
}

export const modelCache = new ModelCacheStore();
export const ModelCache = modelCache;
