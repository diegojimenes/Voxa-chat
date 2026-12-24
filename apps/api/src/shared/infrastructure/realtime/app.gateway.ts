import { Inject, Injectable, Logger } from '@nestjs/common';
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
import { PresenceStore } from './presence.store';
import {
  WsHandlerRegistry,
  type WsAuthenticatedUser,
} from './ws-handler.registry';

interface AuthedSocket extends Socket {
  data: {
    user?: WsAuthenticatedUser;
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
  cors: {
    origin: true,
    credentials: true,
  },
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

  @WebSocketServer()
  private server?: Server;

  constructor(
    @Inject(TOKEN_SERVICE_PORT)
    private readonly tokenService: TokenServicePort,
    @Inject(PresenceStore)
    private readonly presenceStore: PresenceStore,
    @Inject(WsHandlerRegistry)
    private readonly wsRegistry: WsHandlerRegistry,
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

    await socket.join(`user:${user.userId}`);
    const becameOnline = this.presenceStore.addConnection(user.userId, socket.id);

    for (const [eventName, handler] of this.wsRegistry.getEventEntries()) {
      socket.on(
        eventName,
        async (payload: unknown, ack?: (response: WsAck<unknown>) => void) => {
          try {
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
      this.emitToAllAuthenticated(PRESENCE_WS_EVENTS.UPDATE, {
        userId: user.userId,
        online: true,
      });
    }
  }

  async handleDisconnect(socket: AuthedSocket): Promise<void> {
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
      this.emitToAllAuthenticated(PRESENCE_WS_EVENTS.UPDATE, {
        userId: user.userId,
        online: false,
      });
    }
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
