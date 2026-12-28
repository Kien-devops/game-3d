import { useState } from 'react';
import type { ConnectionStatus } from '../network/useGameSocket';

interface LobbyOverlayProps {
  status: ConnectionStatus;
  roomCode: string | null;
  queuedPosition: number | null;
  error: string | null;
  onQuickMatch: (name: string) => void;
  onCreateRoom: (name: string) => void;
  onJoinRoom: (name: string, code: string) => void;
  onStartBot: (name: string) => void;
  onLeaveRoom: () => void;
  onClearError: () => void;
}

export function LobbyOverlay({
  status,
  roomCode,
  queuedPosition,
  error,
  onQuickMatch,
  onCreateRoom,
  onJoinRoom,
  onStartBot,
  onLeaveRoom,
  onClearError,
}: LobbyOverlayProps) {
  const [name, setName] = useState('Duelist');
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const isConnected = status === 'connected';
  const cleanName = name.trim() || 'Duelist';

  const handleCopy = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="lobby-backdrop">
      <div className="lobby-card">
        <div className="lobby-header">
          <h1 className="lobby-title">Blade Arena 3D</h1>
          <span className={`status-pill ${isConnected ? 'online' : 'offline'}`}>
            {status === 'connected' ? 'ONLINE' : status === 'connecting' ? 'CONNECTING' : 'OFFLINE'}
          </span>
        </div>

        {error && (
          <div className="error-box" onClick={onClearError} role="alert">
            {error}
          </div>
        )}

        {queuedPosition !== null ? (
          <div className="waiting-box">
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              Đang tìm đối thủ 1v1... (Hàng chờ #{queuedPosition})
            </div>
            <button type="button" className="btn" onClick={onLeaveRoom}>
              Hủy tìm trận
            </button>
          </div>
        ) : roomCode ? (
          <div className="waiting-box">
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Gửi mã phòng này cho bạn bè để vào solo 1:1
            </div>
            <div className="room-code-display">{roomCode}</div>
            <div className="btn-grid">
              <button type="button" className="btn btn-primary" onClick={handleCopy}>
                {copied ? 'Đã copy mã' : 'Copy mã phòng'}
              </button>
              <button type="button" className="btn" onClick={onLeaveRoom}>
                Rời phòng
              </button>
            </div>
          </div>
        ) : (
          <>
            <label className="field-label">
              Tên nhân vật
              <input
                className="text-input"
                type="text"
                maxLength={18}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nhập tên..."
              />
            </label>

            <button
              type="button"
              className="btn btn-primary"
              disabled={!isConnected}
              onClick={() => onQuickMatch(cleanName)}
            >
              Quick Match 1v1
            </button>

            <div className="btn-grid">
              <button
                type="button"
                className="btn"
                disabled={!isConnected}
                onClick={() => onCreateRoom(cleanName)}
              >
                Tạo phòng riêng
              </button>
              <button
                type="button"
                className="btn"
                disabled={!isConnected}
                onClick={() => onStartBot(cleanName)}
              >
                Đấu thử với Bot
              </button>
            </div>

            <div className="join-row">
              <input
                className="text-input mono"
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="MÃ PHÒNG"
              />
              <button
                type="button"
                className="btn"
                disabled={!isConnected || joinCode.trim().length !== 6}
                onClick={() => onJoinRoom(cleanName, joinCode.trim())}
              >
                Vào
              </button>
            </div>
          </>
        )}

        <div className="controls-legend">
          <div>
            <span className="kbd">WASD</span> Di chuyển
          </div>
          <div>
            <span className="kbd">LMB / J</span> Chém kiếm
          </div>
          <div>
            <span className="kbd">RMB / K</span> Đỡ / Parry
          </div>
          <div>
            <span className="kbd">Space</span> Lướt (Dash)
          </div>
        </div>
      </div>
    </div>
  );
}
