// Authenticated Socket.IO client singleton for PlayMe Social
import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;
let currentToken: string | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(window.location.origin, {
      path: '/social-ws',
      transports: ['websocket', 'polling'],
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1200,
    });
  }
  return socket;
}

export function connectSocket(token: string): Socket {
  const s = getSocket();
  if (s.connected && currentToken === token) {
    return s;
  }
  if (s.connected && currentToken !== token) {
    s.disconnect();
  }
  currentToken = token;
  s.auth = { token };
  s.connect();
  return s;
}

export function disconnectSocket() {
  currentToken = null;
  if (socket?.connected) {
    socket.disconnect();
  }
}
