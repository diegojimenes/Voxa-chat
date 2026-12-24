import { Injectable } from '@nestjs/common';
import type { PresenceReaderPort } from '../../domain/ports/presence-reader.port';

@Injectable()
export class PresenceStore implements PresenceReaderPort {
  private readonly userSockets = new Map<string, Set<string>>();

  /**
   * Adds a socket connection for a user.
   * Returns true if the user transitioned from offline to online.
   */
  addConnection(userId: string, socketId: string): boolean {
    let sockets = this.userSockets.get(userId);
    const wasOffline = !sockets || sockets.size === 0;
    if (!sockets) {
      sockets = new Set<string>();
      this.userSockets.set(userId, sockets);
    }
    sockets.add(socketId);
    return wasOffline;
  }

  /**
   * Removes a socket connection for a user.
   * Returns true if the user transitioned from online to offline.
   */
  removeConnection(userId: string, socketId: string): boolean {
    const sockets = this.userSockets.get(userId);
    if (!sockets) {
      return false;
    }
    sockets.delete(socketId);
    if (sockets.size === 0) {
      this.userSockets.delete(userId);
      return true;
    }
    return false;
  }

  isOnline(userId: string): boolean {
    const sockets = this.userSockets.get(userId);
    return Boolean(sockets && sockets.size > 0);
  }

  getSocketIds(userId: string): string[] {
    const sockets = this.userSockets.get(userId);
    return sockets ? Array.from(sockets) : [];
  }

  getOnlineUserIds(): string[] {
    return Array.from(this.userSockets.keys());
  }
}
