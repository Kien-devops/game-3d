export interface Vec2 {
  readonly x: number;
  readonly z: number;
}

export interface Pillar {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly height: number;
}

export const ARENA_RADIUS = 18;
export const PLAYER_RADIUS = 0.62;
export const PICKUP_RADIUS = 0.95;

export const ARENA_PILLARS: readonly Pillar[] = [
  { id: 'nw', x: -7.5, z: -7.5, radius: 1.35, height: 4.5 },
  { id: 'ne', x: 7.5, z: -7.5, radius: 1.35, height: 4.5 },
  { id: 'sw', x: -7.5, z: 7.5, radius: 1.35, height: 4.5 },
  { id: 'se', x: 7.5, z: 7.5, radius: 1.35, height: 4.5 },
];

export const PICKUP_SPAWN_POINTS: readonly Vec2[] = [
  { x: 0, z: 0 },
  { x: -11.5, z: 0 },
  { x: 11.5, z: 0 },
  { x: 0, z: -11.5 },
  { x: 0, z: 11.5 },
  { x: -4.5, z: -4.5 },
  { x: 4.5, z: 4.5 },
];

export const TICK_RATE_HZ = 30;
export const TICK_MS = 1000 / TICK_RATE_HZ;
export const HEARTBEAT_INTERVAL_MS = 15_000;

export const MAX_HP = 100;
export const MAX_STAMINA = 100;
export const STAMINA_REGEN_PER_SEC = 24;
export const STAMINA_REGEN_HASTE_MULT = 1.65;

export const MOVE_SPEED = 7.4;
export const MOVE_SPEED_GUARD_MULT = 0.5;
export const MOVE_SPEED_HASTE_MULT = 1.38;

export const DASH_SPEED = 20.5;
export const DASH_DURATION_MS = 170;
export const DASH_COOLDOWN_MS = 950;
export const DASH_STAMINA_COST = 24;

export const SWORD_RANGE = 3.05;
export const SWORD_ARC_RAD = Math.PI * 0.72;
export const SWORD_DAMAGE = 20;
export const SWORD_FLAME_MULT = 1.5;
export const SWORD_COMBO_RESET_MS = 950;
export const SWORD_COMBO3_DAMAGE_MULT = 1.35;
export const SWORD_COMBO3_KNOCKBACK_MULT = 1.6;
export const SWORD_COOLDOWN_MS = 420;
export const SWORD_WINDUP_MS = 85;
export const SWORD_ACTIVE_MS = 160;
export const SWORD_RECOVERY_MS = 185;
export const SWORD_STAMINA_COST = 11;

export const GUARD_DAMAGE_REDUCTION = 0.75;
export const GUARD_STAMINA_DRAIN_ON_HIT = 14;
export const PARRY_WINDOW_MS = 210;
export const PARRY_STUN_MS = 750;
export const PARRY_KNOCKBACK = 6.5;
export const HIT_KNOCKBACK = 4.2;

export const ITEM_SPAWN_INTERVAL_MS = 9_500;
export const ITEM_INITIAL_SPAWN_DELAY_MS = 2_500;
export const ITEM_MAX_ACTIVE = 4;
export const ITEM_FLAME_DURATION_MS = 8_000;
export const ITEM_HASTE_DURATION_MS = 7_500;
export const ITEM_SHIELD_AMOUNT = 40;
export const ITEM_HEAL_AMOUNT = 35;

export const ROUND_COUNTDOWN_MS = 3_000;
export const ROUND_OVER_DELAY_MS = 2_600;
export const ROUNDS_TO_WIN = 2;
export const ROOM_CODE_LENGTH = 6;
