import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import {
  CLOCK_PORT,
} from '../../../../shared/domain/ports/clock.port';
import type {
  MusicLoadHandle,
  MusicPlaybackRuntimePort,
  MusicTrackEndScheduleInput,
} from '../../domain/ports/music-playback-runtime.port';

interface ActiveLoad {
  loadId: string;
  controller: AbortController;
}

interface ActiveTimer {
  trackId: string;
  startedAtServerMs: number;
  timeout: NodeJS.Timeout;
}

@Injectable()
export class MusicRoomRuntimeRegistry implements MusicPlaybackRuntimePort {
  private readonly logger = new Logger(MusicRoomRuntimeRegistry.name);
  private readonly loads = new Map<string, ActiveLoad>();
  private readonly timers = new Map<string, ActiveTimer>();

  constructor(@Inject(CLOCK_PORT) private readonly clock: ClockPort) {}

  beginLoad(channelId: string): MusicLoadHandle {
    this.cancelCurrentLoad(channelId);
    const controller = new AbortController();
    const loadId = randomUUID();
    this.loads.set(channelId, { loadId, controller });
    return {
      loadId,
      signal: controller.signal,
      cancel: () => controller.abort(),
    };
  }

  endLoad(_channelId: string, _loadId: string): void {
    // AbortSignal listeners are removed by the download provider in its finally block.
    // activeLoadId stays intact until beginLoad / cancelCurrentLoad / disposeRoom.
  }

  isCurrentLoad(channelId: string, loadId: string): boolean {
    return this.loads.get(channelId)?.loadId === loadId;
  }

  cancelCurrentLoad(channelId: string): void {
    const active = this.loads.get(channelId);
    if (!active) {
      return;
    }
    this.loads.delete(channelId);
    active.controller.abort();
  }

  scheduleTrackEnd(input: MusicTrackEndScheduleInput): void {
    this.cancelTrackEnd(input.channelId);
    const delayMs = Math.max(0, input.atServerMs - this.clock.nowMs());
    const timeout = setTimeout(() => {
      this.timers.delete(input.channelId);
      try {
        void Promise.resolve(input.onDue()).catch((error: unknown) => {
          this.logger.warn(
            `music.timer.failed category=${error instanceof Error ? error.name : 'unknown'}`,
          );
        });
      } catch (error: unknown) {
        this.logger.warn(
          `music.timer.failed category=${error instanceof Error ? error.name : 'unknown'}`,
        );
      }
    }, delayMs);
    timeout.unref?.();
    this.timers.set(input.channelId, {
      trackId: input.trackId,
      startedAtServerMs: input.startedAtServerMs,
      timeout,
    });
  }

  cancelTrackEnd(channelId: string): void {
    const active = this.timers.get(channelId);
    if (!active) {
      return;
    }
    clearTimeout(active.timeout);
    this.timers.delete(channelId);
  }

  disposeRoom(channelId: string): void {
    this.cancelCurrentLoad(channelId);
    this.cancelTrackEnd(channelId);
  }
}
