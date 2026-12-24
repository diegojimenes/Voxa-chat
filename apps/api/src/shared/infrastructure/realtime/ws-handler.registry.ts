import { Injectable } from '@nestjs/common';

export interface WsAuthenticatedUser {
  userId: string;
  username: string;
}

export interface WsConnectionContext {
  socketId: string;
  user: WsAuthenticatedUser;
}

export interface WsEventContext extends WsConnectionContext {
  payload: unknown;
}

export type WsEventHandlerFn = (ctx: WsEventContext) => Promise<unknown> | unknown;

/**
 * Pluggable contract for Wave 2B modules (voice, messaging, groups)
 * to register Socket.IO event handlers and lifecycle hooks without
 * modifying AppGateway directly.
 */
export interface WsFeatureHandler {
  readonly name: string;
  readonly events?: Record<string, WsEventHandlerFn>;
  onConnect?: (ctx: WsConnectionContext) => Promise<void> | void;
  onDisconnect?: (ctx: WsConnectionContext) => Promise<void> | void;
}

@Injectable()
export class WsHandlerRegistry {
  private readonly features = new Map<string, WsFeatureHandler>();
  private readonly eventHandlers = new Map<string, WsEventHandlerFn>();

  register(feature: WsFeatureHandler): void {
    this.features.set(feature.name, feature);
    if (feature.events) {
      for (const [eventName, handler] of Object.entries(feature.events)) {
        this.eventHandlers.set(eventName, handler);
      }
    }
  }

  getEventEntries(): Array<[string, WsEventHandlerFn]> {
    return Array.from(this.eventHandlers.entries());
  }

  async runOnConnect(ctx: WsConnectionContext): Promise<void> {
    for (const feature of this.features.values()) {
      if (feature.onConnect) {
        await feature.onConnect(ctx);
      }
    }
  }

  async runOnDisconnect(ctx: WsConnectionContext): Promise<void> {
    for (const feature of this.features.values()) {
      if (feature.onDisconnect) {
        await feature.onDisconnect(ctx);
      }
    }
  }
}
