use crate::bot::{BotController, BotObservation};
use crate::protocol::{
    ActiveBuffs, CombatEvent, CombatEventKind, GameMode, ItemPickup, ItemType, PlayerInput,
    PlayerState, RoomPhase, RoomSnapshot, ARENA_PILLARS, ARENA_RADIUS, DASH_COOLDOWN_MS,
    DASH_DURATION_MS, DASH_SPEED, DASH_STAMINA_COST, GUARD_DAMAGE_REDUCTION,
    GUARD_STAMINA_DRAIN_ON_HIT, HIT_KNOCKBACK, ITEM_FLAME_DURATION_MS, ITEM_HASTE_DURATION_MS,
    ITEM_HEAL_AMOUNT, ITEM_INITIAL_SPAWN_DELAY_MS, ITEM_MAX_ACTIVE, ITEM_SHIELD_AMOUNT,
    ITEM_SPAWN_INTERVAL_MS, MAX_HP, MAX_STAMINA, MOVE_SPEED, MOVE_SPEED_GUARD_MULT,
    MOVE_SPEED_HASTE_MULT, PARRY_KNOCKBACK, PARRY_STUN_MS, PARRY_WINDOW_MS, PICKUP_RADIUS,
    PICKUP_SPAWN_POINTS, PLAYER_RADIUS, ROUNDS_TO_WIN, ROUND_COUNTDOWN_MS, ROUND_OVER_DELAY_MS,
    SNAPSHOT_EVERY_TICKS, STAMINA_REGEN_HASTE_MULT, STAMINA_REGEN_PER_SEC, SWORD_ACTIVE_MS,
    SWORD_ARC_RAD, SWORD_COMBO3_DAMAGE_MULT, SWORD_COMBO3_KNOCKBACK_MULT, SWORD_COMBO_RESET_MS,
    SWORD_COOLDOWN_MS, SWORD_DAMAGE, SWORD_FLAME_MULT, SWORD_RANGE, SWORD_RECOVERY_MS,
    SWORD_STAMINA_COST, SWORD_WINDUP_MS,
};
use rand::Rng;
use std::f64::consts::PI;
use std::time::{SystemTime, UNIX_EPOCH};

const ALL_ITEM_TYPES: [ItemType; 4] = [
    ItemType::FlameBlade,
    ItemType::AegisShield,
    ItemType::HealOrb,
    ItemType::HasteBoots,
];

#[derive(Debug, Clone)]
struct InternalPlayer {
    id: String,
    slot: u8,
    name: String,
    is_bot: bool,
    x: f64,
    z: f64,
    vx: f64,
    vz: f64,
    facing: f64,
    hp: i32,
    max_hp: i32,
    shield: i32,
    stamina: f64,
    max_stamina: f64,
    score: u32,
    guarding: bool,
    parry_active: bool,
    attacking: bool,
    combo_step: u8,
    attack_timer_ms: f64,
    attack_cooldown_ms: f64,
    dashing: bool,
    dash_timer_ms: f64,
    dash_cooldown_ms: f64,
    stun_timer_ms: f64,
    hit_flash_ms: f64,
    flame_blade_ms: f64,
    haste_ms: f64,
    input: PlayerInput,
    prev_attack: bool,
    prev_dash: bool,
    prev_guard: bool,
    guard_elapsed_ms: f64,
    attack_hit_applied: bool,
    knockback_vx: f64,
    knockback_vz: f64,
    rematch_ready: bool,
    combo_reset_timer_ms: f64,
}

impl InternalPlayer {
    fn new(id: String, slot: u8, name: String, is_bot: bool) -> Self {
        let (x, z, facing) = spawn_position_for_slot(slot);
        Self {
            id,
            slot,
            name,
            is_bot,
            x,
            z,
            vx: 0.0,
            vz: 0.0,
            facing,
            hp: MAX_HP,
            max_hp: MAX_HP,
            shield: 0,
            stamina: MAX_STAMINA,
            max_stamina: MAX_STAMINA,
            score: 0,
            guarding: false,
            parry_active: false,
            attacking: false,
            combo_step: 0,
            attack_timer_ms: 0.0,
            attack_cooldown_ms: 0.0,
            dashing: false,
            dash_timer_ms: 0.0,
            dash_cooldown_ms: 0.0,
            stun_timer_ms: 0.0,
            hit_flash_ms: 0.0,
            flame_blade_ms: 0.0,
            haste_ms: 0.0,
            input: PlayerInput::default(),
            prev_attack: false,
            prev_dash: false,
            prev_guard: false,
            guard_elapsed_ms: 0.0,
            attack_hit_applied: false,
            knockback_vx: 0.0,
            knockback_vz: 0.0,
            rematch_ready: false,
            combo_reset_timer_ms: 0.0,
        }
    }

    fn observation(&self) -> BotObservation {
        BotObservation {
            x: self.x,
            z: self.z,
            hp: self.hp,
            shield: self.shield,
            stamina: self.stamina,
            attack_cooldown_ms: self.attack_cooldown_ms,
            dash_cooldown_ms: self.dash_cooldown_ms,
            flame_blade_ms: self.flame_blade_ms,
            haste_ms: self.haste_ms,
            attacking: self.attacking,
            attack_timer_ms: self.attack_timer_ms,
        }
    }

    fn to_state(&self) -> PlayerState {
        PlayerState {
            id: self.id.clone(),
            slot: self.slot,
            name: self.name.clone(),
            is_bot: self.is_bot,
            x: round_n(self.x, 3),
            z: round_n(self.z, 3),
            vx: round_n(self.vx, 3),
            vz: round_n(self.vz, 3),
            facing: round_n(self.facing, 3),
            hp: self.hp,
            max_hp: self.max_hp,
            shield: self.shield,
            stamina: round_n(self.stamina, 1),
            max_stamina: self.max_stamina,
            score: self.score,
            guarding: self.guarding,
            parry_active: self.parry_active,
            attacking: self.attacking,
            combo_step: self.combo_step,
            attack_timer_ms: self.attack_timer_ms.round() as i64,
            attack_cooldown_ms: self.attack_cooldown_ms.round() as i64,
            dashing: self.dashing,
            dash_timer_ms: self.dash_timer_ms.round() as i64,
            dash_cooldown_ms: self.dash_cooldown_ms.round() as i64,
            stun_timer_ms: self.stun_timer_ms.round() as i64,
            hit_flash_ms: self.hit_flash_ms.round() as i64,
            buffs: ActiveBuffs {
                flame_blade_ms: self.flame_blade_ms.round() as i64,
                haste_ms: self.haste_ms.round() as i64,
            },
        }
    }
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn round_n(value: f64, decimals: u32) -> f64 {
    let factor = 10_f64.powi(decimals as i32);
    (value * factor).round() / factor
}

fn normalize_angle_diff(target: f64, source: f64) -> f64 {
    let mut diff = target - source;
    while diff > PI {
        diff -= PI * 2.0;
    }
    while diff < -PI {
        diff += PI * 2.0;
    }
    diff
}

fn spawn_position_for_slot(slot: u8) -> (f64, f64, f64) {
    if slot == 0 {
        (0.0, 9.5, PI)
    } else {
        (0.0, -9.5, 0.0)
    }
}

fn resolve_arena_and_pillars(p: &mut InternalPlayer) {
    for pillar in &ARENA_PILLARS {
        let dx = p.x - pillar.x;
        let dz = p.z - pillar.z;
        let dist_raw = dx.hypot(dz);
        let dist = if dist_raw > 0.0 { dist_raw } else { 0.001 };
        let min_dist = pillar.radius + PLAYER_RADIUS;
        if dist < min_dist {
            let push = min_dist - dist;
            p.x += (dx / dist) * push;
            p.z += (dz / dist) * push;
        }
    }

    let dist_from_center = p.x.hypot(p.z);
    let max_dist = ARENA_RADIUS - PLAYER_RADIUS;
    if dist_from_center > max_dist {
        let scale = max_dist / dist_from_center;
        p.x *= scale;
        p.z *= scale;
    }
}

fn resolve_player_separation(a: &mut InternalPlayer, b: &mut InternalPlayer) {
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    let dist_raw = dx.hypot(dz);
    let dist = if dist_raw > 0.0 { dist_raw } else { 0.001 };
    let min_dist = PLAYER_RADIUS * 2.0;
    if dist < min_dist {
        let push = (min_dist - dist) * 0.5;
        let nx = dx / dist;
        let nz = dz / dist;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        resolve_arena_and_pillars(a);
        resolve_arena_and_pillars(b);
    }
}

pub struct DuelRoom {
    pub code: String,
    pub mode: GameMode,
    players: Vec<InternalPlayer>,
    items: Vec<ItemPickup>,
    pending_events: Vec<CombatEvent>,
    phase: RoomPhase,
    round: u32,
    phase_timer_ms: f64,
    item_spawn_timer_ms: f64,
    winner_id: Option<String>,
    match_winner_id: Option<String>,
    tick_count: u64,
    next_event_id: u64,
    next_item_id: u64,
    bot_controller: BotController,
}

impl DuelRoom {
    pub fn new(code: String, mode: GameMode) -> Self {
        Self {
            code,
            mode,
            players: Vec::with_capacity(2),
            items: Vec::new(),
            pending_events: Vec::new(),
            phase: RoomPhase::Waiting,
            round: 1,
            phase_timer_ms: 0.0,
            item_spawn_timer_ms: ITEM_INITIAL_SPAWN_DELAY_MS,
            winner_id: None,
            match_winner_id: None,
            tick_count: 0,
            next_event_id: 1,
            next_item_id: 1,
            bot_controller: BotController::new(),
        }
    }

    pub fn player_count(&self) -> usize {
        self.players.len()
    }

    pub fn human_player_ids(&self) -> Vec<String> {
        self.players
            .iter()
            .filter(|p| !p.is_bot)
            .map(|p| p.id.clone())
            .collect()
    }

    pub fn current_phase(&self) -> RoomPhase {
        self.phase
    }

    pub fn add_player(&mut self, id: String, name: String, is_bot: bool) -> Option<u8> {
        if self.players.len() >= 2 {
            return None;
        }
        let has_slot_0 = self.players.iter().any(|p| p.slot == 0);
        let slot: u8 = if has_slot_0 { 1 } else { 0 };
        self.players.push(InternalPlayer::new(id, slot, name, is_bot));
        self.players.sort_by_key(|p| p.slot);

        if self.players.len() == 2 {
            self.start_round(1);
        }
        Some(slot)
    }

    pub fn remove_player(&mut self, player_id: &str) -> bool {
        let Some(idx) = self.players.iter().position(|p| p.id == player_id) else {
            return false;
        };
        self.players.remove(idx);
        if self.players.len() < 2 && self.phase != RoomPhase::Waiting {
            self.phase = RoomPhase::Waiting;
            self.phase_timer_ms = 0.0;
            self.items.clear();
        }
        true
    }

    pub fn set_input(&mut self, player_id: &str, input: PlayerInput) {
        if let Some(player) = self.players.iter_mut().find(|p| p.id == player_id && !p.is_bot) {
            player.input = input;
        }
    }

    pub fn request_rematch(&mut self, player_id: &str) {
        if self.phase != RoomPhase::MatchOver {
            return;
        }
        if let Some(player) = self.players.iter_mut().find(|p| p.id == player_id) {
            player.rematch_ready = true;
        } else {
            return;
        }

        let all_ready = self.players.iter().all(|p| p.is_bot || p.rematch_ready);
        if all_ready && self.players.len() == 2 {
            for p in &mut self.players {
                p.score = 0;
                p.rematch_ready = false;
            }
            self.match_winner_id = None;
            self.winner_id = None;
            self.start_round(1);
        }
    }

    fn start_round(&mut self, round_number: u32) {
        self.round = round_number;
        self.phase = RoomPhase::Countdown;
        self.phase_timer_ms = ROUND_COUNTDOWN_MS;
        self.winner_id = None;
        self.items.clear();
        self.item_spawn_timer_ms = ITEM_INITIAL_SPAWN_DELAY_MS;
        self.pending_events.clear();

        for p in &mut self.players {
            let (x, z, facing) = spawn_position_for_slot(p.slot);
            p.x = x;
            p.z = z;
            p.vx = 0.0;
            p.vz = 0.0;
            p.facing = facing;
            p.hp = MAX_HP;
            p.shield = 0;
            p.stamina = MAX_STAMINA;
            p.guarding = false;
            p.parry_active = false;
            p.attacking = false;
            p.combo_step = 0;
            p.combo_reset_timer_ms = 0.0;
            p.attack_timer_ms = 0.0;
            p.attack_cooldown_ms = 0.0;
            p.dashing = false;
            p.dash_timer_ms = 0.0;
            p.dash_cooldown_ms = 0.0;
            p.stun_timer_ms = 0.0;
            p.hit_flash_ms = 0.0;
            p.flame_blade_ms = 0.0;
            p.haste_ms = 0.0;
            p.guard_elapsed_ms = 0.0;
            p.attack_hit_applied = false;
            p.knockback_vx = 0.0;
            p.knockback_vz = 0.0;
            p.prev_attack = false;
            p.prev_dash = false;
            p.prev_guard = false;
        }
    }

    fn emit_event(
        &mut self,
        kind: CombatEventKind,
        x: f64,
        z: f64,
        actor_id: String,
        timestamp_ms: i64,
        target_id: Option<String>,
        value: Option<i32>,
        item_type: Option<ItemType>,
    ) {
        let id = self.next_event_id;
        self.next_event_id += 1;
        self.pending_events.push(CombatEvent {
            id,
            kind,
            x,
            z,
            actor_id,
            target_id,
            value,
            item_type,
            timestamp_ms,
        });
    }

    /// Runs one 60Hz internal physics tick.
    /// Returns `Some(RoomSnapshot)` at 30Hz (every 2 ticks) OR immediately when
    /// combat events or phase transitions occur.
    pub fn step(&mut self, dt_ms: f64, timestamp_ms: i64) -> Option<RoomSnapshot> {
        self.tick_count += 1;
        let prev_phase = self.phase;

        match self.phase {
            RoomPhase::Countdown => {
                self.phase_timer_ms -= dt_ms;
                if self.phase_timer_ms <= 0.0 {
                    self.phase = RoomPhase::Fighting;
                    self.phase_timer_ms = 0.0;
                }
            }
            RoomPhase::Fighting => {
                self.update_fighting(dt_ms, timestamp_ms);
            }
            RoomPhase::RoundOver => {
                self.phase_timer_ms -= dt_ms;
                if self.phase_timer_ms <= 0.0 {
                    if self.match_winner_id.is_some() {
                        self.phase = RoomPhase::MatchOver;
                        self.phase_timer_ms = 0.0;
                    } else {
                        self.start_round(self.round + 1);
                    }
                }
            }
            RoomPhase::Waiting | RoomPhase::MatchOver => {}
        }

        let phase_changed = self.phase != prev_phase;
        let has_events = !self.pending_events.is_empty();
        let scheduled_snapshot = self.tick_count.is_multiple_of(SNAPSHOT_EVERY_TICKS);

        if phase_changed || has_events || scheduled_snapshot {
            Some(self.take_snapshot(timestamp_ms))
        } else {
            None
        }
    }

    fn update_fighting(&mut self, dt_ms: f64, timestamp_ms: i64) {
        if self.players.len() < 2 {
            return;
        }

        // Update bot AI input if present
        let obs0 = self.players[0].observation();
        let obs1 = self.players[1].observation();
        if self.players[0].is_bot {
            self.players[0].input =
                self.bot_controller
                    .compute_input(&obs0, &obs1, &self.items, dt_ms);
        }
        if self.players[1].is_bot {
            self.players[1].input =
                self.bot_controller
                    .compute_input(&obs1, &obs0, &self.items, dt_ms);
        }

        let dt_sec = dt_ms / 1000.0;
        let mut emitted = Vec::new();
        for p in &mut self.players {
            Self::update_player_timers(p, dt_ms);
            Self::update_player_action_and_move(p, dt_ms, dt_sec, timestamp_ms, &mut emitted);
        }
        for (kind, x, z, actor_id, value) in emitted {
            self.emit_event(kind, x, z, actor_id, timestamp_ms, None, value, None);
        }

        // Resolve player vs player push separation
        {
            let (left, right) = self.players.split_at_mut(1);
            resolve_player_separation(&mut left[0], &mut right[0]);
        }

        // Resolve sword attacks in both directions
        let mut attack_events = Vec::new();
        {
            let (left, right) = self.players.split_at_mut(1);
            Self::resolve_attack(&mut left[0], &mut right[0], &mut attack_events);
            Self::resolve_attack(&mut right[0], &mut left[0], &mut attack_events);
        }
        for (kind, x, z, actor_id, target_id, value) in attack_events {
            self.emit_event(kind, x, z, actor_id, timestamp_ms, target_id, value, None);
        }

        // Update item spawning & pickups
        self.update_items(dt_ms, timestamp_ms);

        // Check KO condition
        if self.players[0].hp <= 0 || self.players[1].hp <= 0 {
            let hp0 = self.players[0].hp;
            let hp1 = self.players[1].hp;
            if hp0 != hp1 {
                let (winner_idx, loser_idx) = if hp0 > hp1 { (0, 1) } else { (1, 0) };
                self.players[winner_idx].score += 1;
                let winner_id = self.players[winner_idx].id.clone();
                let winner_score = self.players[winner_idx].score;
                let loser_id = self.players[loser_idx].id.clone();
                let lx = self.players[loser_idx].x;
                let lz = self.players[loser_idx].z;
                self.winner_id = Some(winner_id.clone());
                self.emit_event(
                    CombatEventKind::Ko,
                    lx,
                    lz,
                    winner_id.clone(),
                    timestamp_ms,
                    Some(loser_id),
                    None,
                    None,
                );
                if winner_score >= ROUNDS_TO_WIN {
                    self.match_winner_id = Some(winner_id);
                }
            } else {
                self.winner_id = None;
            }
            self.phase = RoomPhase::RoundOver;
            self.phase_timer_ms = ROUND_OVER_DELAY_MS;
        }
    }

    fn update_player_timers(p: &mut InternalPlayer, dt_ms: f64) {
        p.attack_cooldown_ms = (p.attack_cooldown_ms - dt_ms).max(0.0);
        p.dash_cooldown_ms = (p.dash_cooldown_ms - dt_ms).max(0.0);
        p.stun_timer_ms = (p.stun_timer_ms - dt_ms).max(0.0);
        p.hit_flash_ms = (p.hit_flash_ms - dt_ms).max(0.0);
        p.flame_blade_ms = (p.flame_blade_ms - dt_ms).max(0.0);
        p.haste_ms = (p.haste_ms - dt_ms).max(0.0);

        if p.dashing {
            p.dash_timer_ms = (p.dash_timer_ms - dt_ms).max(0.0);
            if p.dash_timer_ms == 0.0 {
                p.dashing = false;
            }
        }

        if p.attacking {
            p.attack_timer_ms = (p.attack_timer_ms - dt_ms).max(0.0);
            if p.attack_timer_ms == 0.0 {
                p.attacking = false;
                p.attack_hit_applied = false;
            }
        }

        if p.combo_reset_timer_ms > 0.0 {
            p.combo_reset_timer_ms = (p.combo_reset_timer_ms - dt_ms).max(0.0);
            if p.combo_reset_timer_ms == 0.0 && !p.attacking {
                p.combo_step = 0;
            }
        }
    }

    fn update_player_action_and_move(
        p: &mut InternalPlayer,
        dt_ms: f64,
        dt_sec: f64,
        _timestamp_ms: i64,
        out_events: &mut Vec<(CombatEventKind, f64, f64, String, Option<i32>)>,
    ) {
        let input = p.input;
        let attack_pressed = input.attack && !p.prev_attack;
        let dash_pressed = input.dash && !p.prev_dash;
        let guard_held = input.guard;
        let can_act = p.stun_timer_ms <= 0.0;

        if can_act {
            p.facing = input.aim_angle;
        }

        // Dash trigger
        if can_act
            && dash_pressed
            && !p.dashing
            && p.dash_cooldown_ms <= 0.0
            && p.stamina >= DASH_STAMINA_COST
        {
            p.dashing = true;
            p.dash_timer_ms = DASH_DURATION_MS;
            p.dash_cooldown_ms = DASH_COOLDOWN_MS;
            p.stamina -= DASH_STAMINA_COST;
            p.guarding = false;
            p.parry_active = false;
            out_events.push((CombatEventKind::Dash, p.x, p.z, p.id.clone(), None));
        }

        // Guard / Parry state
        if can_act && guard_held && !p.attacking && !p.dashing && p.stamina > 2.0 {
            if !p.prev_guard {
                p.guard_elapsed_ms = 0.0;
            } else {
                p.guard_elapsed_ms += dt_ms;
            }
            p.guarding = true;
            p.parry_active = p.guard_elapsed_ms <= PARRY_WINDOW_MS;
        } else {
            p.guarding = false;
            p.parry_active = false;
            p.guard_elapsed_ms = 0.0;
        }

        // Attack trigger
        if can_act
            && attack_pressed
            && !p.attacking
            && !p.guarding
            && p.attack_cooldown_ms <= 0.0
            && p.stamina >= SWORD_STAMINA_COST
        {
            p.attacking = true;
            p.combo_step = if p.combo_reset_timer_ms > 0.0 {
                (p.combo_step % 3) + 1
            } else {
                1
            };
            p.combo_reset_timer_ms = SWORD_COMBO_RESET_MS;
            p.attack_timer_ms = SWORD_WINDUP_MS + SWORD_ACTIVE_MS + SWORD_RECOVERY_MS;
            p.attack_cooldown_ms = SWORD_COOLDOWN_MS;
            p.attack_hit_applied = false;
            p.stamina -= SWORD_STAMINA_COST;
            out_events.push((
                CombatEventKind::Slash,
                p.x,
                p.z,
                p.id.clone(),
                Some(p.combo_step as i32),
            ));
        }

        // Stamina regeneration
        if !p.dashing && !p.attacking && !p.guarding {
            let regen_mult = if p.haste_ms > 0.0 {
                STAMINA_REGEN_HASTE_MULT
            } else {
                1.0
            };
            p.stamina = (p.stamina + STAMINA_REGEN_PER_SEC * regen_mult * dt_sec).min(MAX_STAMINA);
        }

        // Movement velocity
        let mut move_x = if can_act { input.move_x } else { 0.0 };
        let mut move_z = if can_act { input.move_z } else { 0.0 };
        let mag = move_x.hypot(move_z);
        if mag > 1.0 {
            move_x /= mag;
            move_z /= mag;
        }

        let mut speed = MOVE_SPEED;
        if p.haste_ms > 0.0 {
            speed *= MOVE_SPEED_HASTE_MULT;
        }
        if p.guarding {
            speed *= MOVE_SPEED_GUARD_MULT;
        }
        if p.attacking {
            speed *= 0.55;
        }

        if p.dashing {
            let dir_x = if mag > 0.05 { move_x } else { p.facing.sin() };
            let dir_z = if mag > 0.05 { move_z } else { p.facing.cos() };
            p.vx = dir_x * DASH_SPEED;
            p.vz = dir_z * DASH_SPEED;
        } else {
            p.vx = move_x * speed + p.knockback_vx;
            p.vz = move_z * speed + p.knockback_vz;
        }

        // Decay knockback smoothly
        let decay = 0.001_f64.powf(dt_sec);
        p.knockback_vx *= decay;
        p.knockback_vz *= decay;

        p.x += p.vx * dt_sec;
        p.z += p.vz * dt_sec;

        resolve_arena_and_pillars(p);

        p.prev_attack = input.attack;
        p.prev_dash = input.dash;
        p.prev_guard = guard_held;
    }

    fn resolve_attack(
        attacker: &mut InternalPlayer,
        defender: &mut InternalPlayer,
        out_events: &mut Vec<(CombatEventKind, f64, f64, String, Option<String>, Option<i32>)>,
    ) {
        if !attacker.attacking || attacker.attack_hit_applied || attacker.stun_timer_ms > 0.0 {
            return;
        }

        let total_ms = SWORD_WINDUP_MS + SWORD_ACTIVE_MS + SWORD_RECOVERY_MS;
        let elapsed_ms = total_ms - attacker.attack_timer_ms;
        if elapsed_ms < SWORD_WINDUP_MS || elapsed_ms > SWORD_WINDUP_MS + SWORD_ACTIVE_MS {
            return;
        }

        let dx = defender.x - attacker.x;
        let dz = defender.z - attacker.z;
        let dist = dx.hypot(dz);
        if dist > SWORD_RANGE + PLAYER_RADIUS {
            return;
        }

        let angle_to_defender = dx.atan2(dz);
        let diff = normalize_angle_diff(angle_to_defender, attacker.facing).abs();
        if diff > SWORD_ARC_RAD * 0.5 {
            return;
        }

        attacker.attack_hit_applied = true;
        let nx = if dist > 0.001 {
            dx / dist
        } else {
            attacker.facing.sin()
        };
        let nz = if dist > 0.001 {
            dz / dist
        } else {
            attacker.facing.cos()
        };

        // Parry check
        if defender.parry_active {
            attacker.stun_timer_ms = PARRY_STUN_MS;
            attacker.attacking = false;
            attacker.knockback_vx = -nx * PARRY_KNOCKBACK;
            attacker.knockback_vz = -nz * PARRY_KNOCKBACK;
            defender.stamina = (defender.stamina + 20.0).min(MAX_STAMINA);
            out_events.push((
                CombatEventKind::Parry,
                defender.x,
                defender.z,
                defender.id.clone(),
                Some(attacker.id.clone()),
                None,
            ));
            return;
        }

        let is_finisher = attacker.combo_step == 3;
        let base_damage = SWORD_DAMAGE
            * (if attacker.flame_blade_ms > 0.0 {
                SWORD_FLAME_MULT
            } else {
                1.0
            })
            * (if is_finisher {
                SWORD_COMBO3_DAMAGE_MULT
            } else {
                1.0
            });
        let knock_mult = if is_finisher {
            SWORD_COMBO3_KNOCKBACK_MULT
        } else {
            1.0
        };

        let final_damage: i32 = if defender.guarding {
            let dmg = (base_damage * (1.0 - GUARD_DAMAGE_REDUCTION)).round() as i32;
            defender.stamina = (defender.stamina - GUARD_STAMINA_DRAIN_ON_HIT).max(0.0);
            defender.knockback_vx = nx * (HIT_KNOCKBACK * 0.55 * knock_mult);
            defender.knockback_vz = nz * (HIT_KNOCKBACK * 0.55 * knock_mult);
            out_events.push((
                CombatEventKind::Block,
                defender.x,
                defender.z,
                defender.id.clone(),
                Some(attacker.id.clone()),
                Some(dmg),
            ));
            dmg
        } else {
            let dmg = base_damage.round() as i32;
            defender.knockback_vx = nx * (HIT_KNOCKBACK * knock_mult);
            defender.knockback_vz = nz * (HIT_KNOCKBACK * knock_mult);
            out_events.push((
                CombatEventKind::Hit,
                defender.x,
                defender.z,
                attacker.id.clone(),
                Some(defender.id.clone()),
                Some(dmg),
            ));
            dmg
        };

        defender.hit_flash_ms = 160.0;

        // Apply shield absorption before HP
        let mut remaining = final_damage;
        if defender.shield > 0 {
            let absorbed = defender.shield.min(remaining);
            defender.shield -= absorbed;
            remaining -= absorbed;
        }
        if remaining > 0 {
            defender.hp = (defender.hp - remaining).max(0);
        }
    }

    fn update_items(&mut self, dt_ms: f64, timestamp_ms: i64) {
        self.item_spawn_timer_ms -= dt_ms;
        if self.item_spawn_timer_ms <= 0.0 && self.items.len() < ITEM_MAX_ACTIVE {
            self.spawn_random_item(timestamp_ms, None);
            self.item_spawn_timer_ms = ITEM_SPAWN_INTERVAL_MS;
        }

        let mut picked = Vec::new();
        let mut i = self.items.len();
        while i > 0 {
            i -= 1;
            let item = &self.items[i];
            let mut collector_idx = None;
            for (idx, p) in self.players.iter().enumerate() {
                let dist = (p.x - item.x).hypot(p.z - item.z);
                if dist <= PLAYER_RADIUS + PICKUP_RADIUS {
                    collector_idx = Some(idx);
                    break;
                }
            }
            if let Some(idx) = collector_idx {
                let removed = self.items.remove(i);
                let p = &mut self.players[idx];
                Self::apply_item_effect(p, removed.item_type);
                picked.push((removed.x, removed.z, p.id.clone(), removed.item_type));
            }
        }

        for (x, z, actor_id, item_type) in picked {
            self.emit_event(
                CombatEventKind::Pickup,
                x,
                z,
                actor_id,
                timestamp_ms,
                None,
                None,
                Some(item_type),
            );
        }
    }

    pub fn spawn_random_item(
        &mut self,
        timestamp_ms: i64,
        forced_type: Option<ItemType>,
    ) -> Option<ItemPickup> {
        let available: Vec<_> = PICKUP_SPAWN_POINTS
            .iter()
            .copied()
            .filter(|pt| {
                !self
                    .items
                    .iter()
                    .any(|item| (item.x - pt.x).abs() < 1e-6 && (item.z - pt.z).abs() < 1e-6)
            })
            .collect();

        if available.is_empty() {
            return None;
        }

        let mut rng = rand::rng();
        let spot = available[rng.random_range(0..available.len())];
        let item_type =
            forced_type.unwrap_or_else(|| ALL_ITEM_TYPES[rng.random_range(0..ALL_ITEM_TYPES.len())]);

        let id = format!("item_{}", self.next_item_id);
        self.next_item_id += 1;
        let pickup = ItemPickup {
            id,
            item_type,
            x: spot.x,
            z: spot.z,
            spawned_at_ms: timestamp_ms,
        };
        self.items.push(pickup.clone());
        Some(pickup)
    }

    fn apply_item_effect(p: &mut InternalPlayer, item_type: ItemType) {
        match item_type {
            ItemType::FlameBlade => p.flame_blade_ms = ITEM_FLAME_DURATION_MS,
            ItemType::AegisShield => p.shield = (p.shield + ITEM_SHIELD_AMOUNT).min(80),
            ItemType::HealOrb => p.hp = (p.hp + ITEM_HEAL_AMOUNT).min(MAX_HP),
            ItemType::HasteBoots => p.haste_ms = ITEM_HASTE_DURATION_MS,
        }
    }

    pub fn take_snapshot(&mut self, timestamp_ms: i64) -> RoomSnapshot {
        let events = std::mem::take(&mut self.pending_events);
        self.build_snapshot(timestamp_ms, events)
    }

    pub fn get_snapshot(&self, timestamp_ms: i64) -> RoomSnapshot {
        self.build_snapshot(timestamp_ms, self.pending_events.clone())
    }

    fn build_snapshot(&self, timestamp_ms: i64, events: Vec<CombatEvent>) -> RoomSnapshot {
        RoomSnapshot {
            room_code: self.code.clone(),
            mode: self.mode,
            phase: self.phase,
            round: self.round,
            phase_timer_ms: self.phase_timer_ms.max(0.0).round() as i64,
            winner_id: self.winner_id.clone(),
            match_winner_id: self.match_winner_id.clone(),
            tick: self.tick_count,
            server_time_ms: timestamp_ms,
            players: self.players.iter().map(InternalPlayer::to_state).collect(),
            items: self.items.clone(),
            events,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::PHYSICS_TICK_MS;

    fn advance_to_fighting(room: &mut DuelRoom) -> i64 {
        let mut t = 1_000_i64;
        for _ in 0..200 {
            t += PHYSICS_TICK_MS.round() as i64;
            room.step(PHYSICS_TICK_MS, t);
            if room.current_phase() == RoomPhase::Fighting {
                break;
            }
        }
        t
    }

    fn place_facing(room: &mut DuelRoom, a_x: f64, a_z: f64, b_x: f64, b_z: f64) {
        let dx = b_x - a_x;
        let dz = b_z - a_z;
        let angle_a = dx.atan2(dz);
        let angle_b = (-dx).atan2(-dz);
        room.players[0].x = a_x;
        room.players[0].z = a_z;
        room.players[0].facing = angle_a;
        room.players[0].input.aim_angle = angle_a;
        room.players[1].x = b_x;
        room.players[1].z = b_z;
        room.players[1].facing = angle_b;
        room.players[1].input.aim_angle = angle_b;
    }

    #[test]
    fn countdown_transitions_to_fighting() {
        let mut room = DuelRoom::new("ABC123".to_string(), GameMode::Private);
        assert_eq!(room.current_phase(), RoomPhase::Waiting);

        assert_eq!(room.add_player("p1".to_string(), "Alice".to_string(), false), Some(0));
        assert_eq!(room.current_phase(), RoomPhase::Waiting);

        assert_eq!(room.add_player("p2".to_string(), "Bob".to_string(), false), Some(1));
        assert_eq!(room.current_phase(), RoomPhase::Countdown);

        advance_to_fighting(&mut room);
        assert_eq!(room.current_phase(), RoomPhase::Fighting);
    }

    #[test]
    fn sword_hit_applies_damage_and_knockback() {
        let mut room = DuelRoom::new("HIT001".to_string(), GameMode::Private);
        room.add_player("p1".to_string(), "Alice".to_string(), false);
        room.add_player("p2".to_string(), "Bob".to_string(), false);
        let mut t = advance_to_fighting(&mut room);
        place_facing(&mut room, 0.0, 1.0, 0.0, -1.0);

        // Press attack on p1
        let mut attack_input = room.players[0].input;
        attack_input.attack = true;
        room.set_input("p1", attack_input);

        let mut hit_seen = false;
        for _ in 0..12 {
            t += 16;
            if let Some(snap) = room.step(16.0, t) {
                if snap.events.iter().any(|e| e.kind == CombatEventKind::Hit) {
                    hit_seen = true;
                    break;
                }
            }
        }

        assert!(hit_seen, "expected Hit event within active sword frames");
        assert_eq!(room.players[1].hp, MAX_HP - SWORD_DAMAGE as i32);
        assert!(room.players[1].knockback_vz < 0.0);
    }

    #[test]
    fn parry_stuns_attacker_and_restores_defender_stamina() {
        let mut room = DuelRoom::new("PARRY1".to_string(), GameMode::Private);
        room.add_player("p1".to_string(), "Alice".to_string(), false);
        room.add_player("p2".to_string(), "Bob".to_string(), false);
        let mut t = advance_to_fighting(&mut room);
        place_facing(&mut room, 0.0, 1.0, 0.0, -1.0);

        // Drain p2 stamina slightly to verify +20 stamina reward
        room.players[1].stamina = 50.0;

        let mut p1_input = room.players[0].input;
        p1_input.attack = true;
        room.set_input("p1", p1_input);

        let mut p2_input = room.players[1].input;
        p2_input.guard = true;
        room.set_input("p2", p2_input);

        let mut parry_seen = false;
        for _ in 0..10 {
            t += 16;
            if let Some(snap) = room.step(16.0, t) {
                if snap.events.iter().any(|e| e.kind == CombatEventKind::Parry) {
                    parry_seen = true;
                    break;
                }
            }
        }

        assert!(parry_seen, "expected Parry event during parry window");
        assert!(room.players[0].stun_timer_ms > 0.0);
        assert!(!room.players[0].attacking);
        assert_eq!(room.players[1].hp, MAX_HP);
        assert!(room.players[1].stamina >= 69.0);
    }

    #[test]
    fn item_pickup_spawns_and_applies_effects() {
        let mut room = DuelRoom::new("ITEM01".to_string(), GameMode::Private);
        room.add_player("p1".to_string(), "Alice".to_string(), false);
        room.add_player("p2".to_string(), "Bob".to_string(), false);
        let mut t = advance_to_fighting(&mut room);

        // Damage p1 so heal_orb has visible effect
        room.players[0].hp = 40;

        let item = room
            .spawn_random_item(t, Some(ItemType::HealOrb))
            .expect("item should spawn");
        // Move p1 onto item
        room.players[0].x = item.x;
        room.players[0].z = item.z;

        t += 16;
        let snap = room.step(16.0, t).expect("pickup should trigger immediate snapshot");
        assert!(snap
            .events
            .iter()
            .any(|e| e.kind == CombatEventKind::Pickup && e.item_type == Some(ItemType::HealOrb)));
        assert_eq!(room.players[0].hp, 40 + ITEM_HEAL_AMOUNT);
        assert!(room.items.is_empty());

        // Spawn and verify flame_blade, aegis_shield, haste_boots
        for (item_type, check) in [
            (
                ItemType::FlameBlade,
                (|p: &InternalPlayer| p.flame_blade_ms > 0.0) as fn(&InternalPlayer) -> bool,
            ),
            (ItemType::AegisShield, |p: &InternalPlayer| p.shield == ITEM_SHIELD_AMOUNT),
            (ItemType::HasteBoots, |p: &InternalPlayer| p.haste_ms > 0.0),
        ] {
            let spawned = room.spawn_random_item(t, Some(item_type)).unwrap();
            room.players[0].x = spawned.x;
            room.players[0].z = spawned.z;
            t += 16;
            room.step(16.0, t);
            assert!(check(&room.players[0]), "effect failed for {item_type:?}");
        }
    }

    #[test]
    fn three_hit_combo_progression_and_finisher_damage() {
        let mut room = DuelRoom::new("CMBO03".to_string(), GameMode::Private);
        room.add_player("p1".to_string(), "Alice".to_string(), false);
        room.add_player("p2".to_string(), "Bob".to_string(), false);
        let mut t = advance_to_fighting(&mut room);
        place_facing(&mut room, 0.0, 1.0, 0.0, -1.0);

        let mut recorded_steps = Vec::new();
        let mut recorded_hits = Vec::new();

        for swing in 0..3 {
            // Re-position close for each swing (since hits apply knockback)
            place_facing(&mut room, 0.0, 1.0, 0.0, -1.0);
            room.players[1].hp = MAX_HP;
            room.players[0].stamina = MAX_STAMINA;

            // Press attack
            let mut input = room.players[0].input;
            input.attack = true;
            room.set_input("p1", input);

            for _ in 0..30 {
                t += 16;
                if let Some(snap) = room.step(16.0, t) {
                    for ev in &snap.events {
                        if ev.kind == CombatEventKind::Slash {
                            recorded_steps.push(ev.value);
                        }
                        if ev.kind == CombatEventKind::Hit {
                            recorded_hits.push(ev.value);
                        }
                    }
                }
                // Release attack button after first tick
                if room.players[0].input.attack {
                    let mut release = room.players[0].input;
                    release.attack = false;
                    room.set_input("p1", release);
                }
            }
            assert!(
                room.players[0].combo_reset_timer_ms > 0.0,
                "combo window must remain open after swing {swing}"
            );
        }

        assert_eq!(recorded_steps, vec![Some(1), Some(2), Some(3)]);
        let expected_finisher = (SWORD_DAMAGE * SWORD_COMBO3_DAMAGE_MULT).round() as i32;
        assert_eq!(recorded_hits, vec![Some(20), Some(20), Some(expected_finisher)]);
    }

    #[test]
    fn snapshot_serializes_with_exact_protocol_field_names() {
        let mut room = DuelRoom::new("JSON01".to_string(), GameMode::Bot);
        room.add_player("p1".to_string(), "Alice".to_string(), false);
        room.add_player("bot_JSON01".to_string(), "Iron Warden (Bot)".to_string(), true);
        let snap = room.get_snapshot(12345);
        let val = serde_json::to_value(&snap).expect("serialize snapshot");
        assert_eq!(val["roomCode"], "JSON01");
        assert_eq!(val["mode"], "bot");
        assert_eq!(val["phase"], "countdown");
        assert_eq!(val["players"][0]["isBot"], false);
        assert_eq!(val["players"][1]["isBot"], true);
        assert!(val["players"][0]["buffs"]["flameBladeMs"].is_number());
        assert!(val["players"][0]["buffs"]["hasteMs"].is_number());
    }
}
