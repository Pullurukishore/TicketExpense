import { WebSocket } from 'ws';

declare module 'ws' {
  interface WebSocket {
    isAlive: boolean;
    userId?: string | number;
    userRole?: string;
  }
}

export interface CustomWebSocket extends WebSocket {
  isAlive: boolean;
  userId: string | number;
  userRole?: string;
  on: (event: string, listener: (...args: any[]) => void) => void;
  off: (event: string, listener: (...args: any[]) => void) => void;
}
