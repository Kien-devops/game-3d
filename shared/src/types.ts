export type ItemType = 'flame_blade' | 'aegis_shield' | 'heal_orb' | 'haste_boots';

export type GameMode = 'quick' | 'private' | 'bot';

export type RoomPhase = 'waiting' | 'countdown' | 'fighting' | 'round_over' | 'match_over';

export type CombatEventKind = 'slash' | 'hit' | 'block' | 'parry' | 'dash' | 'pickup' | 'ko';

export interface ActiveBuffs {
  flameBladeMs: number;
  hasteMs: number;
}

export interface PlayerState {
  id: string;
  slot: 0 | 1;
  name: string;
  isBot: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  hp: number;
  maxHp: number;
  shield: number;
  stamina: number;
  maxStamina: number;
  score: number;
  guarding: boolean;
  parryActive: boolean;
  attacking: boolean;
  comboStep: 0 | 1 | 2 | 3;
  attackTimerMs: number;
  attackCooldownMs: number;
  dashing: boolean;
  dashTimerMs: number;
  dashCooldownMs: number;
  stunTimerMs: number;
  hitFlashMs: number;
  buffs: ActiveBuffs;
}

export interface ItemPickup {
  id: string;
  type: ItemType;
  x: number;
  z: number;
  spawnedAtMs: number;
}

export interface CombatEvent {
  id: number;
  kind: CombatEventKind;
  x: number;
  z: number;
  actorId: string;
  targetId?: string;
  value?: number;
  itemType?: ItemType;
  timestampMs: number;
}

export interface RoomSnapshot {
  roomCode: string;
  mode: GameMode;
  phase: RoomPhase;
  round: number;
  phaseTimerMs: number;
  winnerId: string | null;
  matchWinnerId: string | null;
  tick: number;
  serverTimeMs: number;
  players: PlayerState[];
  items: ItemPickup[];
  events: CombatEvent[];
}

export interface PlayerInput {
  moveX: number;
  moveZ: number;
  aimAngle: number;
  attack: boolean;
  guard: boolean;
  dash: boolean;
  seq: number;
}

export type ClientMessage =
  | { type: 'join_quick'; name: string }
  | { type: 'create_room'; name: string }
  | { type: 'join_room'; name: string; roomCode: string }
  | { type: 'start_bot'; name: string }
  | { type: 'input'; input: PlayerInput }
  | { type: 'rematch' }
  | { type: 'leave_room' }
  | { type: 'ping'; clientTimeMs: number };

export type ServerMessage =
  | { type: 'connected'; playerId: string; serverTimeMs: number }
  | { type: 'queued'; position: number }
  | { type: 'room_joined'; roomCode: string; mode: GameMode; playerId: string; slot: 0 | 1 }
  | { type: 'snapshot'; snapshot: RoomSnapshot }
  | { type: 'opponent_left'; roomCode: string }
  | { type: 'left_room' }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong'; clientTimeMs: number; serverTimeMs: number };
