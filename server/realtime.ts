import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyToken } from './auth';

interface TrackedSocket extends WebSocket {
  isAlive?: boolean;
  userId?: string;
  role?: string;
}

let wss: WebSocketServer | null = null;
let heartbeatInterval: NodeJS.Timeout | null = null;

export function initRealtime(server: http.Server): WebSocketServer {
  if (wss) return wss;

  wss = new WebSocketServer({ server, path: '/ws/social' });

  wss.on('connection', (ws: TrackedSocket, req) => {
    ws.isAlive = true;

    try {
      const reqUrl = new URL(req.url || '/ws/social', 'http://localhost');
      const token = reqUrl.searchParams.get('token');
      if (token) {
        const decoded = verifyToken(token);
        if (decoded) {
          ws.userId = decoded.userId;
          ws.role = decoded.role;
        }
      }
    } catch {
      // public read-only listener
    }

    ws.send(
      JSON.stringify({
        type: 'connected',
        payload: { authenticated: Boolean(ws.userId), userId: ws.userId || null },
        timestamp: new Date().toISOString(),
      })
    );

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === 'auth' && typeof msg.token === 'string') {
          const decoded = verifyToken(msg.token);
          if (decoded) {
            ws.userId = decoded.userId;
            ws.role = decoded.role;
          }
        } else if (msg?.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
        }
      } catch {
        // ignore malformed frames
      }
    });
  });

  heartbeatInterval = setInterval(() => {
    if (!wss) return;
    wss.clients.forEach((client) => {
      const tracked = client as TrackedSocket;
      if (tracked.isAlive === false) {
        tracked.terminate();
        return;
      }
      tracked.isAlive = false;
      tracked.ping();
    });
  }, 30000);

  wss.on('close', () => {
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    }
  });

  return wss;
}

export function emitSocialEvent(
  type: string,
  payload: any,
  options?: { userIds?: string[]; adminOnly?: boolean }
): void {
  if (!wss) return;

  const message = JSON.stringify({
    type,
    payload,
    timestamp: new Date().toISOString(),
  });

  wss.clients.forEach((client) => {
    const tracked = client as TrackedSocket;
    if (tracked.readyState !== WebSocket.OPEN) return;

    if (options?.adminOnly) {
      if (tracked.role !== 'admin' && tracked.role !== 'super_admin') return;
    }

    if (options?.userIds && options.userIds.length > 0) {
      if (!tracked.userId || !options.userIds.includes(tracked.userId)) return;
    }

    try {
      tracked.send(message);
    } catch {
      // ignore send failures on closing sockets
    }
  });
}

export function closeRealtime(): void {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
  if (wss) {
    wss.close();
    wss = null;
  }
}
