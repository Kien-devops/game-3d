import {
  ARENA_PILLARS,
  ARENA_RADIUS,
  DASH_COOLDOWN_MS,
  DASH_DURATION_MS,
  DASH_SPEED,
  DASH_STAMINA_COST,
  GUARD_DAMAGE_REDUCTION,
  GUARD_STAMINA_DRAIN_ON_HIT,
  HIT_KNOCKBACK,
  ITEM_FLAME_DURATION_MS,
  ITEM_HASTE_DURATION_MS,
  ITEM_HEAL_AMOUNT,
  ITEM_INITIAL_SPAWN_DELAY_MS,
  ITEM_MAX_ACTIVE,
  ITEM_SHIELD_AMOUNT,
  ITEM_SPAWN_INTERVAL_MS,
  MAX_HP,
  MAX_STAMINA,
  MOVE_SPEED,
  MOVE_SPEED_GUARD_MULT,
  MOVE_SPEED_HASTE_MULT,
  PARRY_KNOCKBACK,
  PARRY_STUN_MS,
  PARRY_WINDOW_MS,
  PICKUP_RADIUS,
  PICKUP_SPAWN_POINTS,
  PLAYER_RADIUS,
  ROUNDS_TO_WIN,
  ROUND_COUNTDOWN_MS,
  ROUND_OVER_DELAY_MS,
  STAMINA_REGEN_HASTE_MULT,
  STAMINA_REGEN_PER_SEC,
  SWORD_ACTIVE_MS,
  SWORD_ARC_RAD,
  SWORD_COMBO3_DAMAGE_MULT,
  SWORD_COMBO3_KNOCKBACK_MULT,
  SWORD_COMBO_RESET_MS,
  SWORD_COOLDOWN_MS,
  SWORD_DAMAGE,
  SWORD_FLAME_MULT,
  SWORD_RANGE,
  SWORD_RECOVERY_MS,
  SWORD_STAMINA_COST,
  SWORD_WINDUP_MS,
  type CombatEvent,
  type GameMode,
  type ItemPickup,
  type ItemType,
  type PlayerInput,
  type PlayerState,
  type RoomPhase,
  type RoomSnapshot,
} from '@blade-arena/shared';
import { BotController } from './bot.js';

interface InternalPlayer extends PlayerState {
  input: PlayerInput;
  prevAttack: boolean;
  prevDash: boolean;
  prevGuard: boolean;
  guardElapsedMs: number;
  attackHitApplied: boolean;
  knockbackVx: number;
  knockbackVz: number;
  rematchReady: boolean;
  comboResetTimerMs: number;
}

const ALL_ITEM_TYPES: readonly ItemType[] = [
  'flame_blade',
  'aegis_shield',
  'heal_orb',
  'haste_boots',
];

function createDefaultInput(): PlayerInput {
  return {
    moveX: 0,
    moveZ: 0,
    aimAngle: 0,
    attack: false,
    guard: false,
    dash: false,
    seq: 0,
  };
}

function normalizeAngleDiff(target: number, source: number): number {
  let diff = target - source;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function spawnPositionForSlot(slot: 0 | 1): { x: number; z: number; facing: number } {
  if (slot === 0) {
    return { x: 0, z: 9.5, facing: Math.PI };
  }
  return { x: 0, z: -9.5, facing: 0 };
}

function createInternalPlayer(
  id: string,
  slot: 0 | 1,
  name: string,
  isBot: boolean,
): InternalPlayer {
  const spawn = spawnPositionForSlot(slot);
  return {
    id,
    slot,
    name,
    isBot,
    x: spawn.x,
    z: spawn.z,
    vx: 0,
    vz: 0,
    facing: spawn.facing,
    hp: MAX_HP,
    maxHp: MAX_HP,
    shield: 0,
    stamina: MAX_STAMINA,
    maxStamina: MAX_STAMINA,
    score: 0,
    guarding: false,
    parryActive: false,
    attacking: false,
    comboStep: 0,
    attackTimerMs: 0,
    attackCooldownMs: 0,
    dashing: false,
    dashTimerMs: 0,
    dashCooldownMs: 0,
    stunTimerMs: 0,
    hitFlashMs: 0,
    buffs: {
      flameBladeMs: 0,
      hasteMs: 0,
    },
    input: createDefaultInput(),
    prevAttack: false,
    prevDash: false,
    prevGuard: false,
    guardElapsedMs: 0,
    attackHitApplied: false,
    knockbackVx: 0,
    knockbackVz: 0,
    rematchReady: false,
    comboResetTimerMs: 0,
  };
}

export class DuelRoom {
  readonly code: string;
  readonly mode: GameMode;

  private players: InternalPlayer[] = [];
  private items: ItemPickup[] = [];
  private events: CombatEvent[] = [];
  private phase: RoomPhase = 'waiting';
  private round = 1;
  private phaseTimerMs = 0;
  private itemSpawnTimerMs = ITEM_INITIAL_SPAWN_DELAY_MS;
  private winnerId: string | null = null;
  private matchWinnerId: string | null = null;
  private tickCount = 0;
  private nextEventId = 1;
  private nextItemId = 1;
  private readonly botController = new BotController();
  private readonly onSnapshot?: (room: DuelRoom, snapshot: RoomSnapshot) => void;

  constructor(
    code: string,
    mode: GameMode,
    onSnapshot?: (room: DuelRoom, snapshot: RoomSnapshot) => void,
  ) {
    this.code = code;
    this.mode = mode;
    this.onSnapshot = onSnapshot;
  }

  get playerCount(): number {
    return this.players.length;
  }

  get humanPlayerIds(): string[] {
    return this.players.filter((p) => !p.isBot).map((p) => p.id);
  }

  get currentPhase(): RoomPhase {
    return this.phase;
  }

  addPlayer(id: string, name: string, isBot = false): 0 | 1 | null {
    if (this.players.length >= 2) {
      return null;
    }
    const usedSlots = new Set(this.players.map((p) => p.slot));
    const slot: 0 | 1 = usedSlots.has(0) ? 1 : 0;
    const player = createInternalPlayer(id, slot, name, isBot);
    this.players.push(player);
    this.players.sort((a, b) => a.slot - b.slot);

    if (this.players.length === 2) {
      this.startRound(1);
    }
    return slot;
  }

  removePlayer(playerId: string): boolean {
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return false;
    this.players.splice(idx, 1);
    if (this.players.length < 2 && this.phase !== 'waiting') {
      this.phase = 'waiting';
      this.phaseTimerMs = 0;
      this.items = [];
    }
    return true;
  }

  setInput(playerId: string, input: PlayerInput): void {
    const player = this.players.find((p) => p.id === playerId);
    if (!player || player.isBot) return;
    player.input = input;
  }

  requestRematch(playerId: string): void {
    if (this.phase !== 'match_over') return;
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return;
    player.rematchReady = true;

    const allReady = this.players.every((p) => p.isBot || p.rematchReady);
    if (allReady && this.players.length === 2) {
      for (const p of this.players) {
        p.score = 0;
        p.rematchReady = false;
      }
      this.matchWinnerId = null;
      this.winnerId = null;
      this.startRound(1);
    }
  }

  private startRound(roundNumber: number): void {
    this.round = roundNumber;
    this.phase = 'countdown';
    this.phaseTimerMs = ROUND_COUNTDOWN_MS;
    this.winnerId = null;
    this.items = [];
    this.itemSpawnTimerMs = ITEM_INITIAL_SPAWN_DELAY_MS;
    this.events = [];

    for (const p of this.players) {
      const spawn = spawnPositionForSlot(p.slot);
      p.x = spawn.x;
      p.z = spawn.z;
      p.vx = 0;
      p.vz = 0;
      p.facing = spawn.facing;
      p.hp = MAX_HP;
      p.shield = 0;
      p.stamina = MAX_STAMINA;
      p.guarding = false;
      p.parryActive = false;
      p.attacking = false;
      p.comboStep = 0;
      p.comboResetTimerMs = 0;
      p.attackTimerMs = 0;
      p.attackCooldownMs = 0;
      p.dashing = false;
      p.dashTimerMs = 0;
      p.dashCooldownMs = 0;
      p.stunTimerMs = 0;
      p.hitFlashMs = 0;
      p.buffs.flameBladeMs = 0;
      p.buffs.hasteMs = 0;
      p.guardElapsedMs = 0;
      p.attackHitApplied = false;
      p.knockbackVx = 0;
      p.knockbackVz = 0;
      p.prevAttack = false;
      p.prevDash = false;
      p.prevGuard = false;
    }
  }

  private emitEvent(
    kind: CombatEvent['kind'],
    x: number,
    z: number,
    actorId: string,
    nowMs: number,
    extra?: { targetId?: string; value?: number; itemType?: ItemType },
  ): void {
    this.events.push({
      id: this.nextEventId++,
      kind,
      x,
      z,
      actorId,
      targetId: extra?.targetId,
      value: extra?.value,
      itemType: extra?.itemType,
      timestampMs: nowMs,
    });
  }

  step(dtMs: number, nowMs = Date.now()): RoomSnapshot {
    this.tickCount += 1;
    this.events = [];

    if (this.phase === 'countdown') {
      this.phaseTimerMs -= dtMs;
      if (this.phaseTimerMs <= 0) {
        this.phase = 'fighting';
        this.phaseTimerMs = 0;
      }
    } else if (this.phase === 'fighting') {
      this.updateFighting(dtMs, nowMs);
    } else if (this.phase === 'round_over') {
      this.phaseTimerMs -= dtMs;
      if (this.phaseTimerMs <= 0) {
        if (this.matchWinnerId) {
          this.phase = 'match_over';
          this.phaseTimerMs = 0;
        } else {
          this.startRound(this.round + 1);
        }
      }
    }

    const snapshot = this.getSnapshot(nowMs);
    this.onSnapshot?.(this, snapshot);
    return snapshot;
  }

  private updateFighting(dtMs: number, nowMs: number): void {
    const p0 = this.players[0];
    const p1 = this.players[1];
    if (!p0 || !p1) return;

    // Update bot AI input if present
    for (const p of this.players) {
      if (p.isBot) {
        const opp = p === p0 ? p1 : p0;
        p.input = this.botController.computeInput(p, opp, this.items, dtMs);
      }
    }

    const dtSec = dtMs / 1000;
    for (const p of this.players) {
      this.updatePlayerTimers(p, dtMs);
      this.updatePlayerActionAndMove(p, dtMs, dtSec, nowMs);
    }

    // Resolve player vs player push separation
    this.resolvePlayerSeparation(p0, p1);

    // Resolve sword attacks
    this.resolveAttack(p0, p1, nowMs);
    this.resolveAttack(p1, p0, nowMs);

    // Update item spawning & pickups
    this.updateItems(dtMs, nowMs);

    // Check KO condition
    if (p0.hp <= 0 || p1.hp <= 0) {
      const winner = p0.hp > p1.hp ? p0 : p1.hp > p0.hp ? p1 : null;
      if (winner) {
        winner.score += 1;
        this.winnerId = winner.id;
        const loser = winner === p0 ? p1 : p0;
        this.emitEvent('ko', loser.x, loser.z, winner.id, nowMs, { targetId: loser.id });
        if (winner.score >= ROUNDS_TO_WIN) {
          this.matchWinnerId = winner.id;
        }
      } else {
        this.winnerId = null;
      }
      this.phase = 'round_over';
      this.phaseTimerMs = ROUND_OVER_DELAY_MS;
    }
  }

  private updatePlayerTimers(p: InternalPlayer, dtMs: number): void {
    p.attackCooldownMs = Math.max(0, p.attackCooldownMs - dtMs);
    p.dashCooldownMs = Math.max(0, p.dashCooldownMs - dtMs);
    p.stunTimerMs = Math.max(0, p.stunTimerMs - dtMs);
    p.hitFlashMs = Math.max(0, p.hitFlashMs - dtMs);
    p.buffs.flameBladeMs = Math.max(0, p.buffs.flameBladeMs - dtMs);
    p.buffs.hasteMs = Math.max(0, p.buffs.hasteMs - dtMs);

    if (p.dashing) {
      p.dashTimerMs = Math.max(0, p.dashTimerMs - dtMs);
      if (p.dashTimerMs === 0) {
        p.dashing = false;
      }
    }

    if (p.attacking) {
      p.attackTimerMs = Math.max(0, p.attackTimerMs - dtMs);
      if (p.attackTimerMs === 0) {
        p.attacking = false;
        p.attackHitApplied = false;
      }
    }

    if (p.comboResetTimerMs > 0) {
      p.comboResetTimerMs = Math.max(0, p.comboResetTimerMs - dtMs);
      if (p.comboResetTimerMs === 0 && !p.attacking) {
        p.comboStep = 0;
      }
    }
  }

  private updatePlayerActionAndMove(
    p: InternalPlayer,
    dtMs: number,
    dtSec: number,
    nowMs: number,
  ): void {
    const input = p.input;
    const attackPressed = input.attack && !p.prevAttack;
    const dashPressed = input.dash && !p.prevDash;
    const guardHeld = input.guard;

    const canAct = p.stunTimerMs <= 0;

    if (canAct) {
      p.facing = input.aimAngle;
    }

    // Dash trigger
    if (
      canAct &&
      dashPressed &&
      !p.dashing &&
      p.dashCooldownMs <= 0 &&
      p.stamina >= DASH_STAMINA_COST
    ) {
      p.dashing = true;
      p.dashTimerMs = DASH_DURATION_MS;
      p.dashCooldownMs = DASH_COOLDOWN_MS;
      p.stamina -= DASH_STAMINA_COST;
      p.guarding = false;
      p.parryActive = false;
      this.emitEvent('dash', p.x, p.z, p.id, nowMs);
    }

    // Guard / Parry state
    if (canAct && guardHeld && !p.attacking && !p.dashing && p.stamina > 2) {
      if (!p.prevGuard) {
        p.guardElapsedMs = 0;
      } else {
        p.guardElapsedMs += dtMs;
      }
      p.guarding = true;
      p.parryActive = p.guardElapsedMs <= PARRY_WINDOW_MS;
    } else {
      p.guarding = false;
      p.parryActive = false;
      p.guardElapsedMs = 0;
    }

    // Attack trigger
    if (
      canAct &&
      attackPressed &&
      !p.attacking &&
      !p.guarding &&
      p.attackCooldownMs <= 0 &&
      p.stamina >= SWORD_STAMINA_COST
    ) {
      p.attacking = true;
      p.comboStep = p.comboResetTimerMs > 0 ? ((p.comboStep % 3) + 1) as 1 | 2 | 3 : 1;
      p.comboResetTimerMs = SWORD_COMBO_RESET_MS;
      p.attackTimerMs = SWORD_WINDUP_MS + SWORD_ACTIVE_MS + SWORD_RECOVERY_MS;
      p.attackCooldownMs = SWORD_COOLDOWN_MS;
      p.attackHitApplied = false;
      p.stamina -= SWORD_STAMINA_COST;
      this.emitEvent('slash', p.x, p.z, p.id, nowMs, { value: p.comboStep });
    }

    // Stamina regeneration
    if (!p.dashing && !p.attacking && !p.guarding) {
      const regenMult = p.buffs.hasteMs > 0 ? STAMINA_REGEN_HASTE_MULT : 1;
      p.stamina = Math.min(MAX_STAMINA, p.stamina + STAMINA_REGEN_PER_SEC * regenMult * dtSec);
    }

    // Movement velocity
    let moveX = canAct ? input.moveX : 0;
    let moveZ = canAct ? input.moveZ : 0;
    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }

    let speed = MOVE_SPEED;
    if (p.buffs.hasteMs > 0) speed *= MOVE_SPEED_HASTE_MULT;
    if (p.guarding) speed *= MOVE_SPEED_GUARD_MULT;
    if (p.attacking) speed *= 0.55;

    if (p.dashing) {
      const dirX = mag > 0.05 ? moveX : Math.sin(p.facing);
      const dirZ = mag > 0.05 ? moveZ : Math.cos(p.facing);
      p.vx = dirX * DASH_SPEED;
      p.vz = dirZ * DASH_SPEED;
    } else {
      p.vx = moveX * speed + p.knockbackVx;
      p.vz = moveZ * speed + p.knockbackVz;
    }

    // Decay knockback smoothly
    p.knockbackVx *= Math.pow(0.001, dtSec);
    p.knockbackVz *= Math.pow(0.001, dtSec);

    p.x += p.vx * dtSec;
    p.z += p.vz * dtSec;

    this.resolveArenaAndPillars(p);

    p.prevAttack = input.attack;
    p.prevDash = input.dash;
    p.prevGuard = guardHeld;
  }

  private resolveArenaAndPillars(p: InternalPlayer): void {
    // Pillars collision
    for (const pillar of ARENA_PILLARS) {
      const dx = p.x - pillar.x;
      const dz = p.z - pillar.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const minDist = pillar.radius + PLAYER_RADIUS;
      if (dist < minDist) {
        const push = minDist - dist;
        p.x += (dx / dist) * push;
        p.z += (dz / dist) * push;
      }
    }

    // Outer circular arena boundary
    const distFromCenter = Math.hypot(p.x, p.z);
    const maxDist = ARENA_RADIUS - PLAYER_RADIUS;
    if (distFromCenter > maxDist) {
      const scale = maxDist / distFromCenter;
      p.x *= scale;
      p.z *= scale;
    }
  }

  private resolvePlayerSeparation(a: InternalPlayer, b: InternalPlayer): void {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const minDist = PLAYER_RADIUS * 2;
    if (dist < minDist) {
      const push = (minDist - dist) * 0.5;
      const nx = dx / dist;
      const nz = dz / dist;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      this.resolveArenaAndPillars(a);
      this.resolveArenaAndPillars(b);
    }
  }

  private resolveAttack(attacker: InternalPlayer, defender: InternalPlayer, nowMs: number): void {
    if (!attacker.attacking || attacker.attackHitApplied || attacker.stunTimerMs > 0) return;

    const totalMs = SWORD_WINDUP_MS + SWORD_ACTIVE_MS + SWORD_RECOVERY_MS;
    const elapsedMs = totalMs - attacker.attackTimerMs;
    if (elapsedMs < SWORD_WINDUP_MS || elapsedMs > SWORD_WINDUP_MS + SWORD_ACTIVE_MS) return;

    const dx = defender.x - attacker.x;
    const dz = defender.z - attacker.z;
    const dist = Math.hypot(dx, dz);
    if (dist > SWORD_RANGE + PLAYER_RADIUS) return;

    const angleToDefender = Math.atan2(dx, dz);
    const diff = Math.abs(normalizeAngleDiff(angleToDefender, attacker.facing));
    if (diff > SWORD_ARC_RAD * 0.5) return;

    attacker.attackHitApplied = true;
    const nx = dist > 0.001 ? dx / dist : Math.sin(attacker.facing);
    const nz = dist > 0.001 ? dz / dist : Math.cos(attacker.facing);

    // Parry check
    if (defender.parryActive) {
      attacker.stunTimerMs = PARRY_STUN_MS;
      attacker.attacking = false;
      attacker.knockbackVx = -nx * PARRY_KNOCKBACK;
      attacker.knockbackVz = -nz * PARRY_KNOCKBACK;
      defender.stamina = Math.min(MAX_STAMINA, defender.stamina + 20);
      this.emitEvent('parry', defender.x, defender.z, defender.id, nowMs, {
        targetId: attacker.id,
      });
      return;
    }

    const isFinisher = attacker.comboStep === 3;
    const baseDamage =
      SWORD_DAMAGE *
      (attacker.buffs.flameBladeMs > 0 ? SWORD_FLAME_MULT : 1) *
      (isFinisher ? SWORD_COMBO3_DAMAGE_MULT : 1);
    const knockMult = isFinisher ? SWORD_COMBO3_KNOCKBACK_MULT : 1;
    let finalDamage = baseDamage;

    if (defender.guarding) {
      finalDamage = Math.round(baseDamage * (1 - GUARD_DAMAGE_REDUCTION));
      defender.stamina = Math.max(0, defender.stamina - GUARD_STAMINA_DRAIN_ON_HIT);
      defender.knockbackVx = nx * (HIT_KNOCKBACK * 0.55 * knockMult);
      defender.knockbackVz = nz * (HIT_KNOCKBACK * 0.55 * knockMult);
      this.emitEvent('block', defender.x, defender.z, defender.id, nowMs, {
        targetId: attacker.id,
        value: finalDamage,
      });
    } else {
      defender.knockbackVx = nx * (HIT_KNOCKBACK * knockMult);
      defender.knockbackVz = nz * (HIT_KNOCKBACK * knockMult);
      this.emitEvent('hit', defender.x, defender.z, attacker.id, nowMs, {
        targetId: defender.id,
        value: Math.round(finalDamage),
      });
    }

    defender.hitFlashMs = 160;

    // Apply shield absorption before HP
    let remaining = Math.round(finalDamage);
    if (defender.shield > 0) {
      const absorbed = Math.min(defender.shield, remaining);
      defender.shield -= absorbed;
      remaining -= absorbed;
    }
    if (remaining > 0) {
      defender.hp = Math.max(0, defender.hp - remaining);
    }
  }

  private updateItems(dtMs: number, nowMs: number): void {
    this.itemSpawnTimerMs -= dtMs;
    if (this.itemSpawnTimerMs <= 0 && this.items.length < ITEM_MAX_ACTIVE) {
      this.spawnRandomItem(nowMs);
      this.itemSpawnTimerMs = ITEM_SPAWN_INTERVAL_MS;
    }

    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const item = this.items[i];
      if (!item) continue;

      for (const p of this.players) {
        const dist = Math.hypot(p.x - item.x, p.z - item.z);
        if (dist <= PLAYER_RADIUS + PICKUP_RADIUS) {
          this.applyItemEffect(p, item.type);
          this.emitEvent('pickup', item.x, item.z, p.id, nowMs, { itemType: item.type });
          this.items.splice(i, 1);
          break;
        }
      }
    }
  }

  spawnRandomItem(nowMs = Date.now(), forcedType?: ItemType): ItemPickup | null {
    const occupied = this.items.map((item) => `${item.x},${item.z}`);
    const available = PICKUP_SPAWN_POINTS.filter(
      (pt) => !occupied.includes(`${pt.x},${pt.z}`),
    );
    if (available.length === 0) return null;

    const spot = available[Math.floor(Math.random() * available.length)]!;
    const itemType =
      forcedType ?? ALL_ITEM_TYPES[Math.floor(Math.random() * ALL_ITEM_TYPES.length)]!;

    const pickup: ItemPickup = {
      id: `item_${this.nextItemId++}`,
      type: itemType,
      x: spot.x,
      z: spot.z,
      spawnedAtMs: nowMs,
    };
    this.items.push(pickup);
    return pickup;
  }

  private applyItemEffect(p: InternalPlayer, itemType: ItemType): void {
    switch (itemType) {
      case 'flame_blade':
        p.buffs.flameBladeMs = ITEM_FLAME_DURATION_MS;
        break;
      case 'aegis_shield':
        p.shield = Math.min(80, p.shield + ITEM_SHIELD_AMOUNT);
        break;
      case 'heal_orb':
        p.hp = Math.min(MAX_HP, p.hp + ITEM_HEAL_AMOUNT);
        break;
      case 'haste_boots':
        p.buffs.hasteMs = ITEM_HASTE_DURATION_MS;
        break;
      default: {
        const _exhaustive: never = itemType;
        throw new Error(`Unhandled item type: ${String(_exhaustive)}`);
      }
    }
  }

  getSnapshot(nowMs = Date.now()): RoomSnapshot {
    return {
      roomCode: this.code,
      mode: this.mode,
      phase: this.phase,
      round: this.round,
      phaseTimerMs: Math.max(0, Math.round(this.phaseTimerMs)),
      winnerId: this.winnerId,
      matchWinnerId: this.matchWinnerId,
      tick: this.tickCount,
      serverTimeMs: nowMs,
      players: this.players.map((p) => ({
        id: p.id,
        slot: p.slot,
        name: p.name,
        isBot: p.isBot,
        x: Number(p.x.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        vx: Number(p.vx.toFixed(3)),
        vz: Number(p.vz.toFixed(3)),
        facing: Number(p.facing.toFixed(3)),
        hp: p.hp,
        maxHp: p.maxHp,
        shield: p.shield,
        stamina: Number(p.stamina.toFixed(1)),
        maxStamina: p.maxStamina,
        score: p.score,
        guarding: p.guarding,
        parryActive: p.parryActive,
        attacking: p.attacking,
        comboStep: p.comboStep,
        attackTimerMs: Math.round(p.attackTimerMs),
        attackCooldownMs: Math.round(p.attackCooldownMs),
        dashing: p.dashing,
        dashTimerMs: Math.round(p.dashTimerMs),
        dashCooldownMs: Math.round(p.dashCooldownMs),
        stunTimerMs: Math.round(p.stunTimerMs),
        hitFlashMs: Math.round(p.hitFlashMs),
        buffs: {
          flameBladeMs: Math.round(p.buffs.flameBladeMs),
          hasteMs: Math.round(p.buffs.hasteMs),
        },
      })),
      items: this.items.map((item) => ({ ...item })),
      events: this.events.map((ev) => ({ ...ev })),
    };
  }
}
