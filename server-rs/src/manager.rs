use crate::protocol::{GameMode, RoomSnapshot, ServerMessage, ROOM_CODE_LENGTH};
use crate::room::DuelRoom;
use rand::Rng;
use std::collections::{HashMap, VecDeque};

const CODE_CHARS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

struct QueuedPlayer {
    player_id: String,
    name: String,
}

pub enum QuickMatchResult {
    Queued { position: usize },
    Matched {
        room_code: String,
        mode: GameMode,
        players: [(String, u8); 2],
    },
}

pub struct LeaveResult {
    pub room_code: Option<String>,
    pub remaining_humans: Vec<String>,
}

pub struct RoomManager {
    rooms: HashMap<String, DuelRoom>,
    player_room: HashMap<String, String>,
    quick_queue: VecDeque<QueuedPlayer>,
}

impl Default for RoomManager {
    fn default() -> Self {
        Self::new()
    }
}

impl RoomManager {
    pub fn new() -> Self {
        Self {
            rooms: HashMap::new(),
            player_room: HashMap::new(),
            quick_queue: VecDeque::new(),
        }
    }

    pub fn active_room_count(&self) -> usize {
        self.rooms.len()
    }

    pub fn queued_player_count(&self) -> usize {
        self.quick_queue.len()
    }

    fn generate_code(&self) -> String {
        let mut rng = rand::rng();
        loop {
            let mut code = String::with_capacity(ROOM_CODE_LENGTH);
            for _ in 0..ROOM_CODE_LENGTH {
                let idx = rng.random_range(0..CODE_CHARS.len());
                code.push(CODE_CHARS[idx] as char);
            }
            if !self.rooms.contains_key(&code) {
                return code;
            }
        }
    }

    pub fn create_private_room(
        &mut self,
        player_id: String,
        name: String,
        now_ms: i64,
    ) -> (String, GameMode, u8, RoomSnapshot) {
        self.leave_current(&player_id);
        let code = self.generate_code();
        let mut room = DuelRoom::new(code.clone(), GameMode::Private);
        let slot = room.add_player(player_id.clone(), name, false).unwrap_or(0);
        let snapshot = room.get_snapshot(now_ms);
        self.rooms.insert(code.clone(), room);
        self.player_room.insert(player_id, code.clone());
        (code, GameMode::Private, slot, snapshot)
    }

    pub fn join_private_room(
        &mut self,
        player_id: String,
        name: String,
        room_code: &str,
    ) -> Result<(String, GameMode, u8), (&'static str, String)> {
        let normalized = room_code.to_ascii_uppercase();
        {
            let Some(room) = self.rooms.get(&normalized) else {
                return Err((
                    "ROOM_NOT_FOUND",
                    format!("Room {normalized} does not exist."),
                ));
            };
            if room.mode != GameMode::Private || room.player_count() >= 2 {
                return Err(("ROOM_FULL", format!("Room {normalized} is already full.")));
            }
        }

        self.leave_current(&player_id);
        let Some(room) = self.rooms.get_mut(&normalized) else {
            return Err((
                "ROOM_NOT_FOUND",
                format!("Room {normalized} does not exist."),
            ));
        };
        let Some(slot) = room.add_player(player_id.clone(), name, false) else {
            return Err(("ROOM_FULL", format!("Room {normalized} is already full.")));
        };
        let mode = room.mode;
        self.player_room.insert(player_id, normalized.clone());
        Ok((normalized, mode, slot))
    }

    pub fn start_bot_match(&mut self, player_id: String, name: String) -> (String, GameMode, u8) {
        self.leave_current(&player_id);
        let code = self.generate_code();
        let mut room = DuelRoom::new(code.clone(), GameMode::Bot);
        let slot = room.add_player(player_id.clone(), name, false).unwrap_or(0);
        room.add_player(format!("bot_{code}"), "Iron Warden (Bot)".to_string(), true);
        self.rooms.insert(code.clone(), room);
        self.player_room.insert(player_id, code.clone());
        (code, GameMode::Bot, slot)
    }

    pub fn enqueue_quick_match(&mut self, player_id: String, name: String) -> QuickMatchResult {
        self.leave_current(&player_id);
        let Some(opponent) = self.quick_queue.pop_front() else {
            self.quick_queue.push_back(QueuedPlayer { player_id, name });
            return QuickMatchResult::Queued {
                position: self.quick_queue.len(),
            };
        };

        let code = self.generate_code();
        let mut room = DuelRoom::new(code.clone(), GameMode::Quick);
        let slot_a = room
            .add_player(opponent.player_id.clone(), opponent.name, false)
            .unwrap_or(0);
        let slot_b = room.add_player(player_id.clone(), name, false).unwrap_or(1);
        self.rooms.insert(code.clone(), room);
        self.player_room.insert(opponent.player_id.clone(), code.clone());
        self.player_room.insert(player_id.clone(), code.clone());

        QuickMatchResult::Matched {
            room_code: code,
            mode: GameMode::Quick,
            players: [(opponent.player_id, slot_a), (player_id, slot_b)],
        }
    }

    pub fn set_input(&mut self, player_id: &str, input: crate::protocol::PlayerInput) {
        if let Some(code) = self.player_room.get(player_id) {
            if let Some(room) = self.rooms.get_mut(code) {
                room.set_input(player_id, input);
            }
        }
    }

    pub fn request_rematch(&mut self, player_id: &str) {
        if let Some(code) = self.player_room.get(player_id) {
            if let Some(room) = self.rooms.get_mut(code) {
                room.request_rematch(player_id);
            }
        }
    }

    pub fn leave_current(&mut self, player_id: &str) -> LeaveResult {
        self.quick_queue.retain(|entry| entry.player_id != player_id);

        let Some(code) = self.player_room.remove(player_id) else {
            return LeaveResult {
                room_code: None,
                remaining_humans: Vec::new(),
            };
        };

        let Some(room) = self.rooms.get_mut(&code) else {
            return LeaveResult {
                room_code: None,
                remaining_humans: Vec::new(),
            };
        };

        room.remove_player(player_id);
        let remaining_humans = room.human_player_ids();
        if remaining_humans.is_empty() {
            self.rooms.remove(&code);
        }

        LeaveResult {
            room_code: Some(code),
            remaining_humans,
        }
    }

    /// Ticks all active rooms at 60Hz and returns `(recipient_ids, json_payload)`
    /// for every room emitting a snapshot on this tick.
    pub fn tick_all(&mut self, dt_ms: f64, now_ms: i64) -> Vec<(Vec<String>, String)> {
        let mut broadcasts = Vec::new();
        for room in self.rooms.values_mut() {
            if let Some(snapshot) = room.step(dt_ms, now_ms) {
                let recipients = room.human_player_ids();
                if recipients.is_empty() {
                    continue;
                }
                if let Ok(payload) = serde_json::to_string(&ServerMessage::Snapshot { snapshot }) {
                    broadcasts.push((recipients, payload));
                }
            }
        }
        broadcasts
    }
}
