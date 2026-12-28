import * as THREE from 'three';
import {
  ARENA_PILLARS,
  ARENA_RADIUS,
  TICK_MS,
  type PlayerInput,
  type RoomSnapshot,
} from '@blade-arena/shared';
import { FighterMesh } from './FighterMesh';
import { PickupMesh } from './PickupMesh';

interface EngineCallbacks {
  onInput: (input: PlayerInput) => void;
  getLocalPlayerId: () => string | null;
}

export class ArenaEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly callbacks: EngineCallbacks;

  private readonly fighters = new Map<string, FighterMesh>();
  private readonly pickups = new Map<string, PickupMesh>();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(0, 0);
  private readonly hitPoint = new THREE.Vector3();

  private readonly keys = new Set<string>();
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private latestSnapshot: RoomSnapshot | null = null;
  private rafId: number | null = null;
  private inputSeq = 0;
  private inputAccumMs = 0;
  private lastFrameMs = performance.now();
  private startMs = performance.now();

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x09090b);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x09090b, 32, 68);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 140);
    this.camera.position.set(0, 18, 22);
    this.camera.lookAt(0, 0, 0);

    this.buildArena();
    this.handleResize();
    this.bindEvents();
    this.loop(performance.now());
  }

  private buildArena(): void {
    const hemi = new THREE.HemisphereLight(0xe4e4e7, 0x18181b, 0.9);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffffff, 1.35);
    sun.position.set(16, 28, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 70;
    const d = 22;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);

    // Arena floor
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 0.8, 0.6, 32),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9, metalness: 0.08 }),
    );
    floor.position.y = -0.3;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Subtle floor grid markings
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(4.8, 5.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x27272a, side: THREE.DoubleSide }),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.02;
    this.scene.add(innerRing);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(ARENA_RADIUS - 0.55, ARENA_RADIUS - 0.1, 48),
      new THREE.MeshBasicMaterial({ color: 0x3f3f46, side: THREE.DoubleSide }),
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.02;
    this.scene.add(outerRing);

    // Stone pillars
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.85, metalness: 0.12 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.7 });
    for (const p of ARENA_PILLARS) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(p.radius, p.radius * 1.06, p.height, 10), pillarMat);
      col.position.set(p.x, p.height / 2, p.z);
      col.castShadow = true;
      col.receiveShadow = true;
      this.scene.add(col);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(p.radius * 1.15, p.radius * 1.05, 0.35, 10), capMat);
      cap.position.set(p.x, p.height + 0.17, p.z);
      this.scene.add(cap);
    }
  }

  setSnapshot(snapshot: RoomSnapshot | null): void {
    this.latestSnapshot = snapshot;
    if (!snapshot) {
      for (const f of this.fighters.values()) {
        this.scene.remove(f.root);
        f.dispose();
      }
      this.fighters.clear();
      for (const p of this.pickups.values()) {
        this.scene.remove(p.root);
      }
      this.pickups.clear();
      return;
    }

    const localId = this.callbacks.getLocalPlayerId();
    const activePlayerIds = new Set(snapshot.players.map((p) => p.id));

    for (const [id, mesh] of this.fighters.entries()) {
      if (!activePlayerIds.has(id)) {
        this.scene.remove(mesh.root);
        mesh.dispose();
        this.fighters.delete(id);
      }
    }

    for (const player of snapshot.players) {
      if (!this.fighters.has(player.id)) {
        const mesh = new FighterMesh(player.id === localId);
        this.fighters.set(player.id, mesh);
        this.scene.add(mesh.root);
      }
    }

    const activeItemIds = new Set(snapshot.items.map((item) => item.id));
    for (const [id, mesh] of this.pickups.entries()) {
      if (!activeItemIds.has(id)) {
        this.scene.remove(mesh.root);
        this.pickups.delete(id);
      }
    }
    for (const item of snapshot.items) {
      if (!this.pickups.has(item.id)) {
        const mesh = new PickupMesh(item);
        this.pickups.set(item.id, mesh);
        this.scene.add(mesh.root);
      }
    }
  }

  private sampleAndSendInput(): void {
    const snap = this.latestSnapshot;
    const localId = this.callbacks.getLocalPlayerId();
    if (!snap || !localId || snap.phase !== 'fighting') return;

    const me = snap.players.find((p) => p.id === localId);
    if (!me) return;

    let moveX = 0;
    let moveZ = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    let aimAngle = me.facing;
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this.hitPoint)) {
      aimAngle = Math.atan2(this.hitPoint.x - me.x, this.hitPoint.z - me.z);
    }

    const input: PlayerInput = {
      moveX,
      moveZ,
      aimAngle,
      attack: this.mouseLeftDown || this.keys.has('KeyJ'),
      guard: this.mouseRightDown || this.keys.has('KeyK'),
      dash: this.keys.has('Space') || this.keys.has('ShiftLeft'),
      seq: ++this.inputSeq,
    };
    this.callbacks.onInput(input);
  }

  private loop = (nowMs: number): void => {
    this.rafId = window.requestAnimationFrame(this.loop);
    const dtMs = Math.min(50, nowMs - this.lastFrameMs);
    const dtSec = dtMs / 1000;
    this.lastFrameMs = nowMs;
    const elapsedSec = (nowMs - this.startMs) / 1000;

    const snap = this.latestSnapshot;
    if (snap) {
      for (const player of snap.players) {
        const mesh = this.fighters.get(player.id);
        mesh?.update(player, dtSec);
      }
      for (const pickup of this.pickups.values()) {
        pickup.animate(elapsedSec);
      }

      const localId = this.callbacks.getLocalPlayerId();
      const me = snap.players.find((p) => p.id === localId);
      const other = snap.players.find((p) => p.id !== localId);
      if (me) {
        const focusX = other ? me.x * 0.65 + other.x * 0.35 : me.x;
        const focusZ = other ? me.z * 0.65 + other.z * 0.35 : me.z;
        const desiredCam = new THREE.Vector3(focusX, 15.5, focusZ + 14.5);
        this.camera.position.lerp(desiredCam, 1 - Math.exp(-6 * dtSec));
        this.camera.lookAt(focusX, 0.8, focusZ);
      }
    } else {
      // Gentle lobby camera orbit
      const angle = elapsedSec * 0.18;
      this.camera.position.set(Math.sin(angle) * 24, 15, Math.cos(angle) * 24);
      this.camera.lookAt(0, 0.5, 0);
    }

    this.inputAccumMs += dtMs;
    if (this.inputAccumMs >= TICK_MS) {
      this.inputAccumMs %= TICK_MS;
      this.sampleAndSendInput();
    }

    this.renderer.render(this.scene, this.camera);
  };

  private handleResize = (): void => {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseLeftDown = true;
    if (e.button === 2) this.mouseRightDown = true;
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseLeftDown = false;
    if (e.button === 2) this.mouseRightDown = false;
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  dispose(): void {
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.dispose();
  }
}
