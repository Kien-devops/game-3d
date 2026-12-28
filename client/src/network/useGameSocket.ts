import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientMessage,
  GameMode,
  PlayerInput,
  RoomSnapshot,
  ServerMessage,
} from '@blade-arena/shared';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

interface GameSocketState {
  status: ConnectionStatus;
  playerId: string | null;
  roomCode: string | null;
  mode: GameMode | null;
  queuedPosition: number | null;
  snapshot: RoomSnapshot | null;
  error: string | null;
  latencyMs: number | null;
  opponentLeft: boolean;
  send: (msg: ClientMessage) => void;
  sendInput: (input: PlayerInput) => void;
  clearError: () => void;
}

function getWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function useGameSocket(): GameSocketState {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const retryDelayRef = useRef(800);
  const unmountedRef = useRef(false);

  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [mode, setMode] = useState<GameMode | null>(null);
  const [queuedPosition, setQueuedPosition] = useState<number | null>(null);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [opponentLeft, setOpponentLeft] = useState(false);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const sendInput = useCallback(
    (input: PlayerInput) => {
      send({ type: 'input', input });
    },
    [send],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  useEffect(() => {
    unmountedRef.current = false;

    const connect = () => {
      if (unmountedRef.current) return;
      setStatus('connecting');
      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) return;
        retryDelayRef.current = 800;
        setStatus('connected');
        setError(null);
        ws.send(JSON.stringify({ type: 'ping', clientTimeMs: performance.now() } satisfies ClientMessage));

        if (pingTimerRef.current !== null) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', clientTimeMs: performance.now() } satisfies ClientMessage));
          }
        }, 5000);
      };

      ws.onmessage = (event) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'connected':
            setPlayerId(msg.playerId);
            break;
          case 'queued':
            setQueuedPosition(msg.position);
            setOpponentLeft(false);
            break;
          case 'room_joined':
            setRoomCode(msg.roomCode);
            setMode(msg.mode);
            setQueuedPosition(null);
            setOpponentLeft(false);
            setError(null);
            break;
          case 'snapshot':
            setSnapshot(msg.snapshot);
            break;
          case 'opponent_left':
            setOpponentLeft(true);
            break;
          case 'left_room':
            setRoomCode(null);
            setMode(null);
            setSnapshot(null);
            setQueuedPosition(null);
            setOpponentLeft(false);
            break;
          case 'error':
            setError(msg.message);
            break;
          case 'pong':
            setLatencyMs(Math.max(1, Math.round(performance.now() - msg.clientTimeMs)));
            break;
          default: {
            const _exhaustive: never = msg;
            throw new Error(`Unhandled server message: ${String(_exhaustive)}`);
          }
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current !== null) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (unmountedRef.current) return;
        setStatus('disconnected');
        setRoomCode(null);
        setMode(null);
        setSnapshot(null);
        setQueuedPosition(null);
        const delay = retryDelayRef.current;
        retryDelayRef.current = Math.min(5000, Math.round(delay * 1.5));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current !== null) window.clearInterval(pingTimerRef.current);
      wsRef.current?.close();
    };
  }, []);

  return {
    status,
    playerId,
    roomCode,
    mode,
    queuedPosition,
    snapshot,
    error,
    latencyMs,
    opponentLeft,
    send,
    sendInput,
    clearError,
  };
}
