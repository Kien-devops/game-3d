use crate::protocol::{
    ItemPickup, ItemType, PlayerInput, ITEM_SHIELD_AMOUNT, MAX_HP, SWORD_RANGE,
};
use rand::random;

pub struct BotObservation {
    pub x: f64,
    pub z: f64,
    pub hp: i32,
    pub shield: i32,
    pub stamina: f64,
    pub attack_cooldown_ms: f64,
    pub dash_cooldown_ms: f64,
    pub flame_blade_ms: f64,
    pub haste_ms: f64,
    pub attacking: bool,
    pub attack_timer_ms: f64,
}

pub struct BotController {
    strafe_dir: f64,
    strafe_timer_ms: f64,
    seq: u64,
}

impl Default for BotController {
    fn default() -> Self {
        Self::new()
    }
}

impl BotController {
    pub fn new() -> Self {
        Self {
            strafe_dir: 1.0,
            strafe_timer_ms: 1500.0,
            seq: 0,
        }
    }

    pub fn compute_input(
        &mut self,
        bot: &BotObservation,
        opponent: &BotObservation,
        items: &[ItemPickup],
        dt_ms: f64,
    ) -> PlayerInput {
        self.strafe_timer_ms -= dt_ms;
        if self.strafe_timer_ms <= 0.0 {
            self.strafe_dir = if random::<f64>() < 0.5 { -1.0 } else { 1.0 };
            self.strafe_timer_ms = 1200.0 + random::<f64>() * 1400.0;
        }

        let dx_opp = opponent.x - bot.x;
        let dz_opp = opponent.z - bot.z;
        let dist_opp_raw = dx_opp.hypot(dz_opp);
        let dist_opp = if dist_opp_raw > 0.0 { dist_opp_raw } else { 0.001 };
        let aim_angle = dx_opp.atan2(dz_opp);

        // Choose a worthwhile item pickup if safe
        let mut target_x = opponent.x;
        let mut target_z = opponent.z;
        let mut chasing_item = false;

        if dist_opp > 4.2 && !items.is_empty() {
            let mut best_score = f64::NEG_INFINITY;
            for item in items {
                let d = (item.x - bot.x).hypot(item.z - bot.z);
                let priority = match item.item_type {
                    ItemType::HealOrb => {
                        if (bot.hp as f64) < (MAX_HP as f64) * 0.72 {
                            12.0
                        } else {
                            1.0
                        }
                    }
                    ItemType::AegisShield => {
                        if (bot.shield as f64) < (ITEM_SHIELD_AMOUNT as f64) * 0.5 {
                            9.0
                        } else {
                            2.0
                        }
                    }
                    ItemType::FlameBlade => {
                        if bot.flame_blade_ms <= 0.0 {
                            10.0
                        } else {
                            3.0
                        }
                    }
                    ItemType::HasteBoots => {
                        if bot.haste_ms <= 0.0 {
                            7.0
                        } else {
                            2.0
                        }
                    }
                };
                let score = priority - d * 0.65;
                if score > best_score && d < 12.0 {
                    best_score = score;
                    target_x = item.x;
                    target_z = item.z;
                    chasing_item = true;
                }
            }
        }

        let dx = target_x - bot.x;
        let dz = target_z - bot.z;
        let dist_raw = dx.hypot(dz);
        let dist = if dist_raw > 0.0 { dist_raw } else { 0.001 };
        let mut move_x = dx / dist;
        let mut move_z = dz / dist;

        // Close-range combat footwork
        if !chasing_item && dist_opp < SWORD_RANGE * 1.15 {
            let perp_x = (-dz_opp / dist_opp) * self.strafe_dir;
            let perp_z = (dx_opp / dist_opp) * self.strafe_dir;
            let push_factor = if dist_opp > 2.2 { 0.55 } else { -0.25 };
            move_x = (dx_opp / dist_opp) * push_factor + perp_x * 0.85;
            move_z = (dz_opp / dist_opp) * push_factor + perp_z * 0.85;
        }

        let norm_raw = move_x.hypot(move_z);
        let norm = if norm_raw > 0.0 { norm_raw } else { 1.0 };
        move_x = (move_x / norm).clamp(-1.0, 1.0);
        move_z = (move_z / norm).clamp(-1.0, 1.0);

        let opponent_attacking_close =
            opponent.attacking && opponent.attack_timer_ms > 160.0 && dist_opp < SWORD_RANGE + 1.1;

        let guard = opponent_attacking_close && random::<f64>() < 0.62 && bot.stamina > 12.0;
        let attack = !guard
            && dist_opp <= SWORD_RANGE * 0.96
            && bot.attack_cooldown_ms <= 0.0
            && bot.stamina >= 14.0
            && random::<f64>() < 0.32;

        let dash = !guard
            && !attack
            && bot.dash_cooldown_ms <= 0.0
            && bot.stamina >= 38.0
            && ((opponent_attacking_close && random::<f64>() < 0.28)
                || (dist_opp > 6.5 && dist_opp < 11.0 && random::<f64>() < 0.04));

        self.seq += 1;
        PlayerInput {
            move_x,
            move_z,
            aim_angle,
            attack,
            guard,
            dash,
            seq: self.seq,
        }
    }
}
