import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  PRESENCE_WS_EVENTS,
  type ErrorPayload,
  type WsAck,
} from '@voxa/contracts';
import type { Server, Socket } from 'socket.io';
import {
  TOKEN_SERVICE_PORT,
  type TokenServicePort,
} from '../../../modules/auth/domain/ports/token-service.port';
import { DomainError } from '../../domain/errors/domain.error';
import type {
  EmitToVoiceRoomOptions,
  RealtimeEmitterPort,
} from '../../domain/ports/realtime-emitter.port';
import { ENV_CONFIG, type EnvConfig } from '../config/env.config';
import { FixedWindowRateLimiter } from '../security/http-rate-limiter.middleware';
import { PresenceStore } from './presence.store';
import { SqlitePresenceAudienceService } from './sqlite-presence-audience.service';
import {
  WsHandlerRegistry,
  type WsAuthenticatedUser,
} from './ws-handler.registry';

const MAX_TIMEOUT_MS = 2_147_483_647;
const WS_EVENTS_MAX_PER_WINDOW = 60;
const WS_EVENTS_WINDOW_MS = 10_000;

interface AuthedSocket extends Socket {
  data: {
    user?: WsAuthenticatedUser;
    tokenExp?: number;
  };
}

function mapWsError(err: unknown): ErrorPayload {
  if (err instanceof DomainError) {
    return {
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    };
  }
  return {
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Erro interno ao processar evento em tempo real.',
  };
}

function extractHandshakeToken(socket: Socket): string | null {
  const auth = socket.handshake.auth as Record<string, unknown> | undefined;
  if (auth && typeof auth.token === 'string' && auth.token.trim().length > 0) {
    return auth.token.trim();
  }

  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    return token.length > 0 ? token : null;
  }

  return null;
}

@Injectable()
@WebSocketGateway({
  pingInterval: 10000,
  pingTimeout: 5000,
})
export class AppGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    RealtimeEmitterPort
{
  private readonly logger = new Logger(AppGateway.name);
  private readonly expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly wsRateLimiter = new FixedWindowRateLimiter();

  @WebSocketServer()
  private server?: Server;

  constructor(
    @Inject(TOKEN_SERVICE_PORT)
    private readonly tokenService: TokenServicePort,
    @Inject(PresenceStore)
    private readonly presenceStore: PresenceStore,
    @Inject(WsHandlerRegistry)
    private readonly wsRegistry: WsHandlerRegistry,
    @Optional()
    @Inject(SqlitePresenceAudienceService)
    private readonly presenceAudience?: SqlitePresenceAudienceService,
    @Optional()
    @Inject(ENV_CONFIG)
    private readonly env?: EnvConfig,
  ) {}

  afterInit(server: Server): void {
    this.server = server;
    server.use(async (socket: AuthedSocket, next) => {
      try {
        const token = extractHandshakeToken(socket);
        if (!token) {
          next(new Error('UNAUTHORIZED'));
          return;
        }

        const payload = await this.tokenService.verify(token);
        if (!payload) {
          next(new Error('UNAUTHORIZED'));
          return;
        }

        socket.data.user = {
          userId: payload.sub,
          username: payload.username,
        };
        socket.data.tokenExp = payload.exp;
        next();
      } catch {
        next(new Error('UNAUTHORIZED'));
      }
    });
  }

  async handleConnection(socket: AuthedSocket): Promise<void> {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    // SEC-07: Disconnect socket automatically when its JWT expires
    if (typeof socket.data.tokenExp === 'number' && Number.isFinite(socket.data.tokenExp)) {
      const remainingMs = socket.data.tokenExp * 1000 - Date.now();
      if (remainingMs <= 0) {
        socket.disconnect(true);
        return;
      }
      if (remainingMs <= MAX_TIMEOUT_MS) {
        const timer = setTimeout(() => {
          this.expiryTimers.delete(socket.id);
          socket.disconnect(true);
        }, remainingMs);
        timer.unref?.();
        this.expiryTimers.set(socket.id, timer);
      }
    }

    await socket.join(`user:${user.userId}`);
    const becameOnline = this.presenceStore.addConnection(user.userId, socket.id);

    const rateLimitEnabled = this.env?.RATE_LIMIT_ENABLED ?? false;

    for (const [eventName, handler] of this.wsRegistry.getEventEntries()) {
      socket.on(
        eventName,
        async (payload: unknown, ack?: (response: WsAck<unknown>) => void) => {
          try {
            if (rateLimitEnabled) {
              const check = this.wsRateLimiter.consume(
                `ws:${socket.id}`,
                WS_EVENTS_MAX_PER_WINDOW,
                WS_EVENTS_WINDOW_MS,
              );
              if (!check.allowed) {
                throw new DomainError(
                  'RATE_LIMIT_EXCEEDED',
                  'Muitos eventos em tempo real. Tente novamente em instantes.',
                );
              }
            }
            const data = await handler({
              socketId: socket.id,
              user,
              payload,
            });
            if (typeof ack === 'function') {
              ack({ ok: true, data });
            }
          } catch (error) {
            if (typeof ack === 'function') {
              ack({ ok: false, error: mapWsError(error) });
            }
          }
        },
      );
    }

    try {
      await this.wsRegistry.runOnConnect({ socketId: socket.id, user });
    } catch (error) {
      this.logger.warn(`Erro em hook onConnect para ${user.userId}: ${String(error)}`);
    }

    if (becameOnline) {
      this.emitScopedPresenceUpdate(user.userId, true);
    }
  }

  async handleDisconnect(socket: AuthedSocket): Promise<void> {
    const expiryTimer = this.expiryTimers.get(socket.id);
    if (expiryTimer) {
      clearTimeout(expiryTimer);
      this.expiryTimers.delete(socket.id);
    }

    const user = socket.data.user;
    if (!user) {
      return;
    }

    try {
      await this.wsRegistry.runOnDisconnect({ socketId: socket.id, user });
    } catch (error) {
      this.logger.warn(`Erro em hook onDisconnect para ${user.userId}: ${String(error)}`);
    }

    const becameOffline = this.presenceStore.removeConnection(user.userId, socket.id);
    if (becameOffline) {
      this.emitScopedPresenceUpdate(user.userId, false);
    }
  }

  private emitScopedPresenceUpdate(userId: string, online: boolean): void {
    const payload = { userId, online };
    if (!this.server) {
      return;
    }
    if (!this.presenceAudience) {
      this.emitToUser(userId, PRESENCE_WS_EVENTS.UPDATE, payload);
      return;
    }
    const audience = this.presenceAudience.getAudienceForUser(userId);
    const rooms = new Set<string>([`user:${userId}`]);
    for (const groupId of audience.groupIds) {
      rooms.add(`group:${groupId}`);
    }
    for (const peerId of audience.peerUserIds) {
      rooms.add(`user:${peerId}`);
    }
    let broadcaster = this.server.to(`user:${userId}`);
    for (const room of rooms) {
      if (room !== `user:${userId}`) {
        broadcaster = broadcaster.to(room);
      }
    }
    broadcaster.emit(PRESENCE_WS_EVENTS.UPDATE, payload);
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  emitToSocket(socketId: string, event: string, payload: unknown): void {
    this.server?.to(socketId).emit(event, payload);
  }

  emitToGroup(groupId: string, event: string, payload: unknown): void {
    this.server?.to(`group:${groupId}`).emit(event, payload);
  }

  emitToChannel(channelId: string, event: string, payload: unknown): void {
    this.server?.to(`channel:${channelId}`).emit(event, payload);
  }

  emitToVoiceRoom(
    channelId: string,
    event: string,
    payload: unknown,
    options?: EmitToVoiceRoomOptions,
  ): void {
    if (!this.server) {
      return;
    }
    const room = `voice:${channelId}`;
    if (options?.excludeSocketId) {
      this.server.to(room).except(options.excludeSocketId).emit(event, payload);
      return;
    }
    this.server.to(room).emit(event, payload);
  }

  emitToAllAuthenticated(event: string, payload: unknown): void {
    this.server?.emit(event, payload);
  }

  joinSocketToRoom(socketId: string, room: string): void {
    const socket = this.server?.sockets.sockets.get(socketId);
    if (socket) {
      void socket.join(room);
    }
  }

  leaveSocketFromRoom(socketId: string, room: string): void {
    const socket = this.server?.sockets.sockets.get(socketId);
    if (socket) {
      void socket.leave(room);
    }
  }

  joinUserSocketsToRoom(userId: string, room: string): void {
    this.server?.in(`user:${userId}`).socketsJoin(room);
  }

  leaveUserSocketsFromRoom(userId: string, room: string): void {
    this.server?.in(`user:${userId}`).socketsLeave(room);
  }

  disconnectUserSockets(userId: string): void {
    this.server?.in(`user:${userId}`).disconnectSockets(true);
  }
}
