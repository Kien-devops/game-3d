use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

#[derive(Debug, Clone, Copy)]
pub struct Vec2 {
    pub x: f64,
    pub z: f64,
}

#[derive(Debug, Clone, Copy)]
#[allow(dead_code)]
pub struct Pillar {
    pub id: &'static str,
    pub x: f64,
    pub z: f64,
    pub radius: f64,
    pub height: f64,
}

pub const ARENA_RADIUS: f64 = 18.0;
pub const PLAYER_RADIUS: f64 = 0.62;
pub const PICKUP_RADIUS: f64 = 0.95;

pub const ARENA_PILLARS: [Pillar; 4] = [
    Pillar { id: "nw", x: -7.5, z: -7.5, radius: 1.35, height: 4.5 },
    Pillar { id: "ne", x: 7.5, z: -7.5, radius: 1.35, height: 4.5 },
    Pillar { id: "sw", x: -7.5, z: 7.5, radius: 1.35, height: 4.5 },
    Pillar { id: "se", x: 7.5, z: 7.5, radius: 1.35, height: 4.5 },
];

pub const PICKUP_SPAWN_POINTS: [Vec2; 7] = [
    Vec2 { x: 0.0, z: 0.0 },
    Vec2 { x: -11.5, z: 0.0 },
    Vec2 { x: 11.5, z: 0.0 },
    Vec2 { x: 0.0, z: -11.5 },
    Vec2 { x: 0.0, z: 11.5 },
    Vec2 { x: -4.5, z: -4.5 },
    Vec2 { x: 4.5, z: 4.5 },
];

pub const PHYSICS_TICK_HZ: u64 = 60;
pub const PHYSICS_TICK_MS: f64 = 1000.0 / PHYSICS_TICK_HZ as f64;
pub const SNAPSHOT_EVERY_TICKS: u64 = 2; // 30Hz snapshots from 60Hz simulation

#[allow(dead_code)]
pub const TICK_RATE_HZ: u64 = 30;
#[allow(dead_code)]
pub const TICK_MS: f64 = 1000.0 / TICK_RATE_HZ as f64;
pub const HEARTBEAT_INTERVAL_MS: u64 = 15_000;
pub const MAX_WS_PAYLOAD_BYTES: usize = 16 * 1024;

pub const MAX_HP: i32 = 100;
pub const MAX_STAMINA: f64 = 100.0;
pub const STAMINA_REGEN_PER_SEC: f64 = 24.0;
pub const STAMINA_REGEN_HASTE_MULT: f64 = 1.65;

pub const MOVE_SPEED: f64 = 7.4;
pub const MOVE_SPEED_GUARD_MULT: f64 = 0.5;
pub const MOVE_SPEED_HASTE_MULT: f64 = 1.38;

pub const DASH_SPEED: f64 = 20.5;
pub const DASH_DURATION_MS: f64 = 170.0;
pub const DASH_COOLDOWN_MS: f64 = 950.0;
pub const DASH_STAMINA_COST: f64 = 24.0;

pub const SWORD_RANGE: f64 = 3.05;
pub const SWORD_ARC_RAD: f64 = PI * 0.72;
pub const SWORD_DAMAGE: f64 = 20.0;
pub const SWORD_FLAME_MULT: f64 = 1.5;
pub const SWORD_COMBO_RESET_MS: f64 = 950.0;
pub const SWORD_COMBO3_DAMAGE_MULT: f64 = 1.35;
pub const SWORD_COMBO3_KNOCKBACK_MULT: f64 = 1.6;
pub const SWORD_COOLDOWN_MS: f64 = 420.0;
pub const SWORD_WINDUP_MS: f64 = 85.0;
pub const SWORD_ACTIVE_MS: f64 = 160.0;
pub const SWORD_RECOVERY_MS: f64 = 185.0;
pub const SWORD_STAMINA_COST: f64 = 11.0;

pub const GUARD_DAMAGE_REDUCTION: f64 = 0.75;
pub const GUARD_STAMINA_DRAIN_ON_HIT: f64 = 14.0;
pub const PARRY_WINDOW_MS: f64 = 210.0;
pub const PARRY_STUN_MS: f64 = 750.0;
pub const PARRY_KNOCKBACK: f64 = 6.5;
pub const HIT_KNOCKBACK: f64 = 4.2;

pub const ITEM_SPAWN_INTERVAL_MS: f64 = 9_500.0;
pub const ITEM_INITIAL_SPAWN_DELAY_MS: f64 = 2_500.0;
pub const ITEM_MAX_ACTIVE: usize = 4;
pub const ITEM_FLAME_DURATION_MS: f64 = 8_000.0;
pub const ITEM_HASTE_DURATION_MS: f64 = 7_500.0;
pub const ITEM_SHIELD_AMOUNT: i32 = 40;
pub const ITEM_HEAL_AMOUNT: i32 = 35;

pub const ROUND_COUNTDOWN_MS: f64 = 3_000.0;
pub const ROUND_OVER_DELAY_MS: f64 = 2_600.0;
pub const ROUNDS_TO_WIN: u32 = 2;
pub const ROOM_CODE_LENGTH: usize = 6;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ItemType {
    FlameBlade,
    AegisShield,
    HealOrb,
    HasteBoots,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GameMode {
    Quick,
    Private,
    Bot,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RoomPhase {
    Waiting,
    Countdown,
    Fighting,
    RoundOver,
    MatchOver,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CombatEventKind {
    Slash,
    Hit,
    Block,
    Parry,
    Dash,
    Pickup,
    Ko,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveBuffs {
    pub flame_blade_ms: i64,
    pub haste_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerState {
    pub id: String,
    pub slot: u8,
    pub name: String,
    pub is_bot: bool,
    pub x: f64,
    pub z: f64,
    pub vx: f64,
    pub vz: f64,
    pub facing: f64,
    pub hp: i32,
    pub max_hp: i32,
    pub shield: i32,
    pub stamina: f64,
    pub max_stamina: f64,
    pub score: u32,
    pub guarding: bool,
    pub parry_active: bool,
    pub attacking: bool,
    pub combo_step: u8,
    pub attack_timer_ms: i64,
    pub attack_cooldown_ms: i64,
    pub dashing: bool,
    pub dash_timer_ms: i64,
    pub dash_cooldown_ms: i64,
    pub stun_timer_ms: i64,
    pub hit_flash_ms: i64,
    pub buffs: ActiveBuffs,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemPickup {
    pub id: String,
    #[serde(rename = "type")]
    pub item_type: ItemType,
    pub x: f64,
    pub z: f64,
    pub spawned_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CombatEvent {
    pub id: u64,
    pub kind: CombatEventKind,
    pub x: f64,
    pub z: f64,
    pub actor_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub item_type: Option<ItemType>,
    pub timestamp_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomSnapshot {
    pub room_code: String,
    pub mode: GameMode,
    pub phase: RoomPhase,
    pub round: u32,
    pub phase_timer_ms: i64,
    pub winner_id: Option<String>,
    pub match_winner_id: Option<String>,
    pub tick: u64,
    pub server_time_ms: i64,
    pub players: Vec<PlayerState>,
    pub items: Vec<ItemPickup>,
    pub events: Vec<CombatEvent>,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerInput {
    pub move_x: f64,
    pub move_z: f64,
    pub aim_angle: f64,
    pub attack: bool,
    pub guard: bool,
    pub dash: bool,
    pub seq: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientMessage {
    JoinQuick { name: String },
    CreateRoom { name: String },
    JoinRoom {
        name: String,
        #[serde(rename = "roomCode")]
        room_code: String,
    },
    StartBot { name: String },
    Input { input: PlayerInput },
    Rematch,
    LeaveRoom,
    Ping {
        #[serde(rename = "clientTimeMs")]
        client_time_ms: f64,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerMessage {
    Connected {
        #[serde(rename = "playerId")]
        player_id: String,
        #[serde(rename = "serverTimeMs")]
        server_time_ms: i64,
    },
    Queued { position: usize },
    RoomJoined {
        #[serde(rename = "roomCode")]
        room_code: String,
        mode: GameMode,
        #[serde(rename = "playerId")]
        player_id: String,
        slot: u8,
    },
    Snapshot { snapshot: RoomSnapshot },
    OpponentLeft {
        #[serde(rename = "roomCode")]
        room_code: String,
    },
    LeftRoom,
    Error { code: String, message: String },
    Pong {
        #[serde(rename = "clientTimeMs")]
        client_time_ms: f64,
        #[serde(rename = "serverTimeMs")]
        server_time_ms: i64,
    },
}

pub fn sanitize_name(raw: &str) -> Result<String, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 18 {
        return Err("Name must be between 1 and 18 characters");
    }
    let cleaned: String = trimmed
        .chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace() || *c == '_' || *c == '-')
        .collect();
    let final_name = cleaned.trim();
    if final_name.is_empty() {
        Ok("Duelist".to_string())
    } else {
        Ok(final_name.to_string())
    }
}

pub fn validate_room_code(raw: &str) -> Result<String, &'static str> {
    let normalized = raw.trim().to_ascii_uppercase();
    if normalized.len() != ROOM_CODE_LENGTH
        || !normalized.chars().all(|c| c.is_ascii_alphanumeric())
    {
        return Err("Room code must be 6 alphanumeric characters");
    }
    Ok(normalized)
}

pub fn validate_player_input(input: &PlayerInput) -> bool {
    let max_angle = PI * 4.0;
    input.move_x.is_finite()
        && (-1.0..=1.0).contains(&input.move_x)
        && input.move_z.is_finite()
        && (-1.0..=1.0).contains(&input.move_z)
        && input.aim_angle.is_finite()
        && (-max_angle..=max_angle).contains(&input.aim_angle)
        && input.seq <= 1_000_000_000
}
