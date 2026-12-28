import { useEffect, useRef } from 'react';
import { useGameSocket } from './network/useGameSocket';
import { ArenaEngine } from './scene/ArenaEngine';
import { LobbyOverlay } from './components/LobbyOverlay';
import { CombatHud } from './components/CombatHud';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);
  const socket = useGameSocket();

  const playerIdRef = useRef<string | null>(null);
  playerIdRef.current = socket.playerId;

  const sendInputRef = useRef(socket.sendInput);
  sendInputRef.current = socket.sendInput;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new ArenaEngine(canvas, {
      onInput: (input) => sendInputRef.current(input),
      getLocalPlayerId: () => playerIdRef.current,
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setSnapshot(socket.snapshot);
  }, [socket.snapshot]);

  const inActiveMatch = socket.snapshot !== null && socket.snapshot.phase !== 'waiting';

  return (
    <div className="arena-root">
      <canvas ref={canvasRef} className="arena-canvas" />

      {!inActiveMatch ? (
        <LobbyOverlay
          status={socket.status}
          roomCode={socket.roomCode}
          queuedPosition={socket.queuedPosition}
          error={socket.error}
          onQuickMatch={(name) => socket.send({ type: 'join_quick', name })}
          onCreateRoom={(name) => socket.send({ type: 'create_room', name })}
          onJoinRoom={(name, roomCode) => socket.send({ type: 'join_room', name, roomCode })}
          onStartBot={(name) => socket.send({ type: 'start_bot', name })}
          onLeaveRoom={() => socket.send({ type: 'leave_room' })}
          onClearError={socket.clearError}
        />
      ) : socket.snapshot ? (
        <CombatHud
          snapshot={socket.snapshot}
          localPlayerId={socket.playerId}
          latencyMs={socket.latencyMs}
          opponentLeft={socket.opponentLeft}
          onRematch={() => socket.send({ type: 'rematch' })}
          onLeave={() => socket.send({ type: 'leave_room' })}
        />
      ) : null}
    </div>
  );
}
