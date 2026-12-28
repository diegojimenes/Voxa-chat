import type { WsAck } from '@voxa/contracts';
import { io, type Socket } from 'socket.io-client';
import { webEnv } from '../../config/env';
import { resolveServerMediaUrls, resolveServerOrigin } from '../http/server-url';

type EventListener = (...args: unknown[]) => void;

export class SocketClient {
  private socket: Socket | null = null;
  private readonly listeners = new Map<string, Map<EventListener, EventListener>>();

  constructor(private readonly wsUrl: string = webEnv.wsUrl) {}

  connect(token: string): Socket {
    if (this.socket) {
      this.disconnect();
    }

    const socket = io(this.wsUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    for (const [event, handlers] of this.listeners.entries()) {
      for (const wrapped of handlers.values()) {
        socket.on(event, wrapped);
      }
    }

    this.socket = socket;
    return socket;
  }

  disconnect(): void {
    if (!this.socket) {
      return;
    }
    this.socket.removeAllListeners();
    this.socket.disconnect();
    this.socket = null;
  }

  isConnected(): boolean {
    return Boolean(this.socket?.connected);
  }

  getSocketId(): string | null {
    return this.socket?.id ?? null;
  }

  on<T = unknown>(event: string, listener: (payload: T) => void): () => void {
    const original = listener as EventListener;
    let map = this.listeners.get(event);
    if (!map) {
      map = new Map<EventListener, EventListener>();
      this.listeners.set(event, map);
    }

    let wrapped = map.get(original);
    if (!wrapped) {
      wrapped = (...args: unknown[]) => {
        const serverOrigin = resolveServerOrigin(this.wsUrl);
        const resolvedArgs = args.map((arg) => resolveServerMediaUrls(arg, serverOrigin));
        original(...resolvedArgs);
      };
      map.set(original, wrapped);
      this.socket?.on(event, wrapped);
    }

    return () => {
      this.off(event, listener);
    };
  }

  off<T = unknown>(event: string, listener: (payload: T) => void): void {
    const original = listener as EventListener;
    const map = this.listeners.get(event);
    const wrapped = map?.get(original);
    if (map && wrapped) {
      map.delete(original);
      if (map.size === 0) {
        this.listeners.delete(event);
      }
      this.socket?.off(event, wrapped);
    }
  }

  emitWithAck<TData = void>(
    event: string,
    payload: unknown,
    timeoutMs = 10000,
  ): Promise<WsAck<TData>> {
    return new Promise((resolve) => {
      if (!this.socket) {
        resolve({
          ok: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Conexão em tempo real indisponível.',
          },
        });
        return;
      }

      this.socket
        .timeout(timeoutMs)
        .emit(event, payload, (err: Error | null, response?: WsAck<TData>) => {
          if (err) {
            resolve({
              ok: false,
              error: {
                code: 'INTERNAL_SERVER_ERROR',
                message: 'Tempo esgotado aguardando resposta do servidor.',
              },
            });
            return;
          }
          if (!response) {
            resolve({
              ok: false,
              error: {
                code: 'INTERNAL_SERVER_ERROR',
                message: 'Resposta vazia do servidor.',
              },
            });
            return;
          }
          if (response.ok && response.data !== undefined) {
            const serverOrigin = resolveServerOrigin(this.wsUrl);
            resolve({
              ...response,
              data: resolveServerMediaUrls(response.data, serverOrigin),
            });
            return;
          }
          resolve(response);
        });
    });
  }
}

export const socketClient = new SocketClient();
