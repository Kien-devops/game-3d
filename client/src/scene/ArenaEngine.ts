import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ARENA_PILLARS,
  ARENA_RADIUS,
  DASH_DURATION_MS,
  DASH_SPEED,
  MOVE_SPEED,
  MOVE_SPEED_GUARD_MULT,
  MOVE_SPEED_HASTE_MULT,
  PLAYER_RADIUS,
  TICK_MS,
  type CombatEvent,
  type PlayerInput,
  type RoomSnapshot,
} from '@blade-arena/shared';
import { FighterMesh } from './FighterMesh';
import { PickupMesh } from './PickupMesh';
import { VfxSystem } from './VfxSystem';
import { createArenaTextures, type ArenaTextureSet } from './ProceduralTextures';

export type GraphicsQuality = 'high' | 'low';

export interface FloatingTextEvent {
  id: number;
  text: string;
  x: number;
  y: number;
  color: string;
}

interface EngineCallbacks {
  onInput: (input: PlayerInput) => void;
  getLocalPlayerId: () => string | null;
  onCombatEvent?: (event: CombatEvent) => void;
  onFloatingText?: (popup: FloatingTextEvent) => void;
}

export class ArenaEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly callbacks: EngineCallbacks;
  private readonly textures: ArenaTextureSet;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly vfx: VfxSystem;

  private readonly fighters = new Map<string, FighterMesh>();
  private readonly pickups = new Map<string, PickupMesh>();
  private readonly torchLights: THREE.PointLight[] = [];
  private readonly torchFlames: THREE.Mesh[] = [];

  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(0, 0);
  private readonly hitPoint = new THREE.Vector3();
  private readonly desiredCam = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();

  private readonly keys = new Set<string>();
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private attackBufferedUntilMs = 0;
  private dashBufferedUntilMs = 0;
  private lastMouseMoveMs = 0;
  private lockOnEnabled = true;

  private latestSnapshot: RoomSnapshot | null = null;
  private lastProcessedEventId = 0;
  private rafId: number | null = null;
  private inputSeq = 0;
  private inputAccumMs = 0;
  private lastFrameMs = performance.now();
  private startMs = performance.now();
  private shakeIntensity = 0;

  // Client-side prediction state for local player
  private predX = 0;
  private predZ = 9.5;
  private predFacing = Math.PI;
  private predInitialized = false;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setClearColor(0x09090b);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x09090b, 34, 72);

    // Metallic PBR reflections using built-in RoomEnvironment
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;

    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 140);
    this.camera.position.set(0, 16, 22);
    this.camera.lookAt(0, 0, 0);

    this.textures = createArenaTextures();
    this.vfx = new VfxSystem(this.scene);

    this.buildArena();
    this.handleResize();
    this.bindEvents();
    this.loop(performance.now());
  }

  setLockOn(enabled: boolean): void {
    this.lockOnEnabled = enabled;
  }

  setQuality(quality: GraphicsQuality): void {
    if (quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      for (const l of this.torchLights) l.visible = false;
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      this.renderer.shadowMap.enabled = true;
      for (const l of this.torchLights) l.visible = true;
    }
    this.handleResize();
  }

  private buildArena(): void {
    const hemi = new THREE.HemisphereLight(0xe4e4e7, 0x18181b, 0.75);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfef3c7, 1.3);
    sun.position.set(16, 28, 14);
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

    // Textured Colosseum floor
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 1.1, 0.8, 36),
      new THREE.MeshStandardMaterial({
        map: this.textures.floorMap,
        bumpMap: this.textures.floorBump,
        bumpScale: 0.08,
        roughness: 0.78,
        metalness: 0.16,
      }),
    );
    floor.position.y = -0.4;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Inlaid brass center rings
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.35, metalness: 0.85 });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(4.8, 5.05, 48), ringMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.02;
    this.scene.add(innerRing);

    const outerTrim = new THREE.Mesh(new THREE.RingGeometry(ARENA_RADIUS - 0.65, ARENA_RADIUS - 0.15, 48), ringMat);
    outerTrim.rotation.x = -Math.PI / 2;
    outerTrim.position.y = 0.02;
    this.scene.add(outerTrim);

    // Outer battlement ring wall
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.textures.stoneMap,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.12,
      roughness: 0.85,
      metalness: 0.15,
    });
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 0.9, ARENA_RADIUS + 1.3, 1.5, 24, 1, true),
      wallMat,
    );
    wall.position.y = 0.75;
    wall.material.side = THREE.DoubleSide;
    this.scene.add(wall);

    // Carved pillars with plinth & capital
    const capMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.5, metalness: 0.4 });
    for (const p of ARENA_PILLARS) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(p.radius * 1.18, p.radius * 1.24, 0.45, 10), capMat);
      base.position.set(p.x, 0.22, p.z);
      base.receiveShadow = true;
      this.scene.add(base);

      const col = new THREE.Mesh(new THREE.CylinderGeometry(p.radius, p.radius * 1.04, p.height, 12), wallMat);
      col.position.set(p.x, p.height / 2, p.z);
      col.castShadow = true;
      col.receiveShadow = true;
      this.scene.add(col);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(p.radius * 1.2, p.radius * 1.06, 0.42, 10), capMat);
      cap.position.set(p.x, p.height + 0.2, p.z);
      this.scene.add(cap);
    }

    // 4 Corner brazier torches for warm depth
    const brazierAngles = [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75, -Math.PI * 0.25];
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    for (const a of brazierAngles) {
      const bx = Math.cos(a) * (ARENA_RADIUS + 0.2);
      const bz = Math.sin(a) * (ARENA_RADIUS + 0.2);

      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.6, 2.2, 8), capMat);
      stand.position.set(bx, 1.1, bz);
      this.scene.add(stand);

      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), flameMat);
      flame.position.set(bx, 2.55, bz);
      this.scene.add(flame);
      this.torchFlames.push(flame);

      const light = new THREE.PointLight(0xf59e0b, 14, 18, 1.8);
      light.position.set(bx, 3.2, bz);
      this.scene.add(light);
      this.torchLights.push(light);
    }
  }

  setSnapshot(snapshot: RoomSnapshot | null): void {
    this.latestSnapshot = snapshot;
    if (!snapshot) {
      this.predInitialized = false;
      this.lastProcessedEventId = 0;
      for (const f of this.fighters.values()) {
        this.scene.remove(f.root);
        f.dispose();
      }
      this.fighters.clear();
      for (const p of this.pickups.values()) {
        this.scene.remove(p.root);
        p.dispose();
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
      if (player.id === localId) {
        if (!this.predInitialized || snapshot.phase === 'countdown') {
          this.predX = player.x;
          this.predZ = player.z;
          this.predFacing = player.facing;
          this.predInitialized = true;
        } else {
          // Smooth reconciliation toward authoritative server position
          const err = Math.hypot(player.x - this.predX, player.z - this.predZ);
          if (err > 3.2) {
            this.predX = player.x;
            this.predZ = player.z;
          } else {
            this.predX += (player.x - this.predX) * 0.22;
            this.predZ += (player.z - this.predZ) * 0.22;
          }
        }
      }
    }

    const activeItemIds = new Set(snapshot.items.map((item) => item.id));
    for (const [id, mesh] of this.pickups.entries()) {
      if (!activeItemIds.has(id)) {
        this.scene.remove(mesh.root);
        mesh.dispose();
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

    // Trigger VFX, screen shake, floating text & SFX for new events
    for (const ev of snapshot.events) {
      if (ev.id <= this.lastProcessedEventId) continue;
      this.lastProcessedEventId = ev.id;
      this.callbacks.onCombatEvent?.(ev);

      const actor = snapshot.players.find((p) => p.id === ev.actorId);
      switch (ev.kind) {
        case 'slash': {
          const isFlame = (actor?.buffs.flameBladeMs ?? 0) > 0;
          const color = isFlame ? 0xf59e0b : ev.actorId === localId ? 0x34d399 : 0xf43f5e;
          this.vfx.spawnSlash(ev.x, ev.z, actor?.facing ?? 0, color, ev.value ?? 1);
          break;
        }
        case 'hit':
          this.vfx.spawnSparks(ev.x, ev.z, 0xfbbf24, 10, 8.5);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
          this.emitPopup(ev.id, `-${ev.value ?? 0}`, ev.x, 2.2, ev.z, '#fca5a5');
          break;
        case 'block':
          this.vfx.spawnSparks(ev.x, ev.z, 0x38bdf8, 7, 6.2);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
          this.emitPopup(ev.id, `BLOCK -${ev.value ?? 0}`, ev.x, 2.2, ev.z, '#7dd3fc');
          break;
        case 'parry':
          this.vfx.spawnSparks(ev.x, ev.z, 0xfef08a, 16, 10.5);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.48);
          this.emitPopup(ev.id, 'PARRY!', ev.x, 2.4, ev.z, '#fde047');
          break;
        case 'dash':
          this.vfx.spawnDust(ev.x, ev.z, 6);
          break;
        case 'pickup': {
          const label =
            ev.itemType === 'flame_blade'
              ? 'FLAME BLADE'
              : ev.itemType === 'aegis_shield'
                ? '+SHIELD'
                : ev.itemType === 'heal_orb'
                  ? '+35 HP'
                  : 'HASTE';
          this.vfx.spawnSparks(ev.x, ev.z, 0x34d399, 10, 5.5);
          this.emitPopup(ev.id, label, ev.x, 2.3, ev.z, '#6ee7b7');
          break;
        }
        case 'ko':
          this.vfx.spawnSparks(ev.x, ev.z, 0xef4444, 22, 11);
          this.shakeIntensity = 0.72;
          this.emitPopup(ev.id, 'KO!', ev.x, 2.5, ev.z, '#ef4444');
          break;
        default: {
          const _exhaustive: never = ev.kind;
          throw new Error(`Unhandled combat event: ${String(_exhaustive)}`);
        }
      }
    }
  }

  private emitPopup(id: number, text: string, x: number, y: number, z: number, color: string): void {
    if (!this.callbacks.onFloatingText) return;
    this.projVec.set(x, y, z).project(this.camera);
    const sx = (this.projVec.x * 0.5 + 0.5) * this.canvas.clientWidth;
    const sy = (-this.projVec.y * 0.5 + 0.5) * this.canvas.clientHeight;
    this.callbacks.onFloatingText({ id, text, x: sx, y: sy, color });
  }

  private readMoveVector(): { moveX: number; moveZ: number } {
    let moveX = 0;
    let moveZ = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }
    return { moveX, moveZ };
  }

  private computeAimAngle(snap: RoomSnapshot, localId: string, nowMs: number): number {
    const other = snap.players.find((p) => p.id !== localId);
    const mouseRecentlyMoved = nowMs - this.lastMouseMoveMs < 1800;

    if (this.lockOnEnabled && other && !mouseRecentlyMoved) {
      return Math.atan2(other.x - this.predX, other.z - this.predZ);
    }

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this.hitPoint)) {
      return Math.atan2(this.hitPoint.x - this.predX, this.hitPoint.z - this.predZ);
    }
    if (other) {
      return Math.atan2(other.x - this.predX, other.z - this.predZ);
    }
    return this.predFacing;
  }

  private sampleAndSendInput(nowMs: number): void {
    const snap = this.latestSnapshot;
    const localId = this.callbacks.getLocalPlayerId();
    if (!snap || !localId || snap.phase !== 'fighting') return;

    const { moveX, moveZ } = this.readMoveVector();
    const aimAngle = this.computeAimAngle(snap, localId, nowMs);
    this.predFacing = aimAngle;

    const attackBuffered = nowMs <= this.attackBufferedUntilMs;
    const dashBuffered = nowMs <= this.dashBufferedUntilMs;
    if (attackBuffered) this.attackBufferedUntilMs = 0;
    if (dashBuffered) this.dashBufferedUntilMs = 0;

    const input: PlayerInput = {
      moveX,
      moveZ,
      aimAngle,
      attack: this.mouseLeftDown || this.keys.has('KeyJ') || this.keys.has('KeyE') || attackBuffered,
      guard: this.mouseRightDown || this.keys.has('KeyK') || this.keys.has('KeyQ'),
      dash: this.keys.has('Space') || this.keys.has('ShiftLeft') || dashBuffered,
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

    // Flicker torch flames gently
    for (let i = 0; i < this.torchFlames.length; i += 1) {
      const f = this.torchFlames[i]!;
      const flick = 0.85 + Math.sin(elapsedSec * 9 + i * 2.1) * 0.16;
      f.scale.set(flick, 1 + Math.sin(elapsedSec * 12 + i) * 0.22, flick);
      const l = this.torchLights[i];
      if (l && l.visible) l.intensity = 12.5 + Math.sin(elapsedSec * 10 + i * 1.7) * 2.5;
    }

    const snap = this.latestSnapshot;
    const localId = this.callbacks.getLocalPlayerId();

    if (snap) {
      const me = snap.players.find((p) => p.id === localId);
      const other = snap.players.find((p) => p.id !== localId);

      // Client-side prediction for zero-lag local movement
      let localSpeed = 0;
      if (me && snap.phase === 'fighting' && me.stunTimerMs <= 0) {
        const { moveX, moveZ } = this.readMoveVector();
        let speed = MOVE_SPEED;
        if (me.buffs.hasteMs > 0) speed *= MOVE_SPEED_HASTE_MULT;
        if (me.guarding) speed *= MOVE_SPEED_GUARD_MULT;
        if (me.attacking) speed *= 0.55;
        if (me.dashing && me.dashTimerMs > DASH_DURATION_MS * 0.2) speed = DASH_SPEED;

        localSpeed = Math.hypot(moveX, moveZ) * speed;
        this.predX += moveX * speed * dtSec;
        this.predZ += moveZ * speed * dtSec;

        for (const pillar of ARENA_PILLARS) {
          const dx = this.predX - pillar.x;
          const dz = this.predZ - pillar.z;
          const dist = Math.hypot(dx, dz) || 0.001;
          const minDist = pillar.radius + PLAYER_RADIUS;
          if (dist < minDist) {
            this.predX += (dx / dist) * (minDist - dist);
            this.predZ += (dz / dist) * (minDist - dist);
          }
        }
        const distCenter = Math.hypot(this.predX, this.predZ);
        const maxDist = ARENA_RADIUS - PLAYER_RADIUS;
        if (distCenter > maxDist) {
          this.predX *= maxDist / distCenter;
          this.predZ *= maxDist / distCenter;
        }
        this.predFacing = this.computeAimAngle(snap, localId!, nowMs);
      }

      for (const player of snap.players) {
        const mesh = this.fighters.get(player.id);
        if (!mesh) continue;
        if (player.id === localId && this.predInitialized) {
          mesh.update(player, dtSec, {
            x: this.predX,
            z: this.predZ,
            facing: this.predFacing,
            speed: localSpeed,
          });
        } else {
          mesh.update(player, dtSec);
        }
      }

      for (const pickup of this.pickups.values()) {
        pickup.animate(elapsedSec);
      }

      if (me) {
        const mx = this.predInitialized ? this.predX : me.x;
        const mz = this.predInitialized ? this.predZ : me.z;
        const focusX = other ? mx * 0.65 + other.x * 0.35 : mx;
        const focusZ = other ? mz * 0.65 + other.z * 0.35 : mz;
        const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
        const shakeY = (Math.random() - 0.5) * this.shakeIntensity;
        this.shakeIntensity = Math.max(0, this.shakeIntensity - dtSec * 2.8);

        this.desiredCam.set(focusX + shakeX, 14.8 + shakeY, focusZ + 13.8);
        this.camera.position.lerp(this.desiredCam, 1 - Math.exp(-7 * dtSec));
        this.camera.lookAt(focusX, 0.9, focusZ);
      }
    } else {
      const angle = elapsedSec * 0.16;
      this.camera.position.set(Math.sin(angle) * 24, 14.5, Math.cos(angle) * 24);
      this.camera.lookAt(0, 0.8, 0);
    }

    this.vfx.update(dtSec);

    this.inputAccumMs += dtMs;
    if (this.inputAccumMs >= TICK_MS) {
      this.inputAccumMs %= TICK_MS;
      this.sampleAndSendInput(nowMs);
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
    if (e.code === 'Space' || e.code === 'ShiftLeft') {
      this.dashBufferedUntilMs = performance.now() + 150;
    }
    if (e.code === 'KeyJ' || e.code === 'KeyE') {
      this.attackBufferedUntilMs = performance.now() + 150;
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.lastMouseMoveMs = performance.now();
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeftDown = true;
      this.attackBufferedUntilMs = performance.now() + 150;
    }
    if (e.button === 2) {
      this.mouseRightDown = true;
    }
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
    this.vfx.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}
