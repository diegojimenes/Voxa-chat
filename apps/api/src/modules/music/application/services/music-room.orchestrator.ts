import {
  MUSIC_WS_EVENTS,
  type MusicActionAckData,
  type MusicQueueAddAckData,
  type MusicQueueRemoveAckData,
  type MusicRoomStateDto,
  type MusicTrackDto,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import {
  assertMusicRoomInvariants,
  cloneMusicRoom,
  createEmptyMusicRoom,
  durationMsOf,
  isTrackInRoom,
  positionMsOf,
  type MusicPlaybackMode,
  type MusicRoomRecord,
} from '../../domain/entities/music-room';
import type { MusicAudioCachePort } from '../../domain/ports/music-audio-cache.port';
import type { MusicPlaybackRuntimePort } from '../../domain/ports/music-playback-runtime.port';
import type {
  MusicCandidate,
  MusicProviderPort,
  MusicTrackInspection,
} from '../../domain/ports/music-provider.port';
import type { MusicRoomPresencePort } from '../../domain/ports/music-room-presence.port';
import type { VoiceMusicStatePort } from '../../domain/ports/voice-music-state.port';
import {
  parseTrackId,
  parseYouTubeUrl,
  sanitizeMusicText,
  thumbnailUrlFor,
} from '../../domain/value-objects/youtube-video';
import { KeyedMusicLock } from './keyed-music-lock';
import { MusicStateMapper } from './music-state.mapper';

export interface MusicOrchestratorConfig {
  maxQueueSize: number;
  maxTrackDurationSec: number;
  maxAudioBytes: number;
  metadataTimeoutMs: number;
  playbackMode?: MusicPlaybackMode;
}

export interface AddMusicCommand {
  channelId: string;
  userId: string;
  trackId?: string;
  url?: string;
}

interface PendingLoad {
  trackId: string;
  loadId: string;
  signal: AbortSignal;
}

interface RecentSearchMetadataEntry {
  candidate: MusicCandidate;
  expiresAtMs: number;
}

const RECENT_SEARCH_CACHE_TTL_MS = 15 * 60_000;
const RECENT_SEARCH_CACHE_MAX_ENTRIES = 500;

const PROVIDER_UNAVAILABLE_MESSAGE =
  'O serviço de música está indisponível no momento. Tente novamente em instantes.';

function isCancellation(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) {
    return true;
  }
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.name === 'MusicLoadCancelledError')
  );
}

function toSafeDomainError(error: unknown): DomainError {
  if (error instanceof DomainError) {
    return error;
  }
  return new DomainError('MUSIC_PROVIDER_UNAVAILABLE', PROVIDER_UNAVAILABLE_MESSAGE);
}

function isProviderUnavailableError(error: unknown, signal?: AbortSignal): boolean {
  if (isCancellation(error, signal)) {
    return true;
  }
  if (error instanceof DomainError) {
    return error.code === 'MUSIC_PROVIDER_UNAVAILABLE';
  }
  return true;
}

/** Pure orchestration of authoritative music state; no framework or IO imports. */
export class MusicRoomOrchestrator {
  private readonly playbackMode: MusicPlaybackMode;
  private readonly recentSearchCache = new Map<string, RecentSearchMetadataEntry>();

  constructor(
    private readonly lock: KeyedMusicLock,
    private readonly store: VoiceMusicStatePort,
    private readonly runtime: MusicPlaybackRuntimePort,
    private readonly cache: MusicAudioCachePort,
    private readonly provider: MusicProviderPort,
    private readonly mapper: MusicStateMapper,
    private readonly realtime: RealtimeEmitterPort,
    private readonly clock: ClockPort,
    private readonly presence: MusicRoomPresencePort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly config: MusicOrchestratorConfig,
  ) {
    this.playbackMode = config.playbackMode ?? 'client_sync';
  }

  withRoomLock<T>(channelId: string, fn: () => T | Promise<T>): Promise<T> {
    return this.lock.withLock(channelId, fn);
  }

  assertMember(channelId: string, userId: string): void {
    if (!this.presence.isUserInRoom(channelId, userId)) {
      throw new DomainError(
        'FORBIDDEN',
        'Você precisa estar na sala de voz para usar o Zunir Música.',
      );
    }
  }

  private snapshot(channelId: string): MusicRoomStateDto {
    return this.mapper.toDto(this.store.get(channelId), channelId);
  }

  private broadcast(channelId: string): MusicRoomStateDto {
    const dto = this.snapshot(channelId);
    this.realtime.emitToVoiceRoom(channelId, MUSIC_WS_EVENTS.STATE_UPDATED, dto);
    return dto;
  }

  private commit(
    channelId: string,
    record: MusicRoomRecord | null,
  ): MusicRoomRecord | null {
    if (record) {
      assertMusicRoomInvariants(record);
    }
    const result = this.store.transact(channelId, () => ({ next: record, result: record }));
    return result;
  }

  private rememberSearchCandidates(results: MusicCandidate[]): void {
    const expiresAtMs = this.clock.nowMs() + RECENT_SEARCH_CACHE_TTL_MS;
    for (const candidate of results) {
      if (candidate.durationSec <= 0) {
        continue;
      }
      if (
        !this.recentSearchCache.has(candidate.trackId) &&
        this.recentSearchCache.size >= RECENT_SEARCH_CACHE_MAX_ENTRIES
      ) {
        const oldestKey = this.recentSearchCache.keys().next().value;
        if (typeof oldestKey === 'string') {
          this.recentSearchCache.delete(oldestKey);
        }
      }
      this.recentSearchCache.set(candidate.trackId, { candidate, expiresAtMs });
    }
  }

  private getRecentSearchInspection(trackId: string): MusicTrackInspection | null {
    const entry = this.recentSearchCache.get(trackId);
    if (!entry) {
      return null;
    }
    if (this.clock.nowMs() > entry.expiresAtMs) {
      this.recentSearchCache.delete(trackId);
      return null;
    }
    return {
      trackId: entry.candidate.trackId,
      title: entry.candidate.title,
      channelName: entry.candidate.channelName,
      durationSec: entry.candidate.durationSec,
      thumbnailUrl: entry.candidate.thumbnailUrl,
      isLive: false,
      isAvailable: true,
      canonicalUrl: `https://www.youtube.com/watch?v=${entry.candidate.trackId}`,
    };
  }

  private buildFallbackClientSyncInspection(trackId: string): MusicTrackInspection {
    return {
      trackId,
      title: `YouTube Video (${trackId})`,
      channelName: 'YouTube',
      durationSec: 0,
      thumbnailUrl: thumbnailUrlFor(trackId),
      isLive: false,
      isAvailable: true,
      canonicalUrl: `https://www.youtube.com/watch?v=${trackId}`,
    };
  }

  private scheduleTrackEndLocked(record: MusicRoomRecord): void {
    if (record.status !== 'playing' || record.startedAtServerMs === null || !record.currentTrack) {
      return;
    }
    const durationMs = durationMsOf(record.currentTrack);
    if (durationMs <= 0) {
      return;
    }
    const trackId = record.currentTrack.id;
    const startedAtServerMs = record.startedAtServerMs;
    const atServerMs = startedAtServerMs + durationMs;
    this.runtime.scheduleTrackEnd({
      channelId: record.channelId,
      trackId,
      startedAtServerMs,
      atServerMs,
      onDue: () =>
        this.handleTrackEnded({
          channelId: record.channelId,
          expectedTrackId: trackId,
          expectedStartedAtServerMs: startedAtServerMs,
        }),
    });
  }

  private promoteNextLocked(
    channelId: string,
    current: MusicRoomRecord,
  ): { record: MusicRoomRecord; pending: PendingLoad | null } {
    this.runtime.cancelCurrentLoad(channelId);
    this.runtime.cancelTrackEnd(channelId);
    if (this.playbackMode === 'server_stream' && current.currentTrack) {
      this.cache.releaseLease(current.currentTrack.id, channelId);
    }

    const next = current.queue.shift() ?? null;
    if (next === null) {
      const fresh = createEmptyMusicRoom(channelId);
      fresh.revision = current.revision + 1;
      return { record: fresh, pending: null };
    }

    if (this.playbackMode === 'client_sync') {
      const updated: MusicRoomRecord = {
        ...cloneMusicRoom(current),
        status: 'playing',
        currentTrack: next,
        queue: [...current.queue],
        startedAtServerMs: this.clock.nowMs(),
        pausedPositionMs: null,
        prepared: true,
        audioMimeType: null,
        lastError: null,
        activeLoadId: null,
        revision: current.revision + 1,
      };
      return { record: updated, pending: null };
    }

    const updated: MusicRoomRecord = {
      ...cloneMusicRoom(current),
      status: 'loading',
      currentTrack: next,
      queue: [...current.queue],
      startedAtServerMs: null,
      pausedPositionMs: null,
      prepared: false,
      audioMimeType: null,
      lastError: null,
      revision: current.revision + 1,
    };
    const handle = this.runtime.beginLoad(channelId);
    updated.activeLoadId = handle.loadId;
    return {
      record: updated,
      pending: { trackId: next.id, loadId: handle.loadId, signal: handle.signal },
    };
  }

  async getState(channelId: string, userId: string): Promise<MusicRoomStateDto> {
    return this.withRoomLock(channelId, () => {
      this.assertMember(channelId, userId);
      return this.snapshot(channelId);
    });
  }

  async search(
    channelId: string,
    userId: string,
    query: string,
  ): Promise<{ query: string; results: MusicCandidate[] }> {
    const cleanQuery = sanitizeMusicText(query, 120, '');
    if (cleanQuery.length < 2) {
      throw new DomainError('VALIDATION_ERROR', 'Informe ao menos 2 caracteres para buscar.');
    }
    await this.withRoomLock(channelId, () => {
      this.assertMember(channelId, userId);
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.metadataTimeoutMs);
    timer.unref?.();
    try {
      const results = await this.provider.search(cleanQuery, {
        limit: 10,
        signal: controller.signal,
      });
      this.rememberSearchCandidates(results);
      return { query: cleanQuery, results };
    } catch (error) {
      if (isCancellation(error, controller.signal)) {
        throw new DomainError('MUSIC_PROVIDER_UNAVAILABLE', PROVIDER_UNAVAILABLE_MESSAGE);
      }
      throw toSafeDomainError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  async addToQueue(cmd: AddMusicCommand): Promise<MusicQueueAddAckData> {
    const trackId = await this.withRoomLock(cmd.channelId, () => {
      this.assertMember(cmd.channelId, cmd.userId);
      const id = cmd.trackId
        ? parseTrackId(cmd.trackId)
        : cmd.url
          ? parseYouTubeUrl(cmd.url).trackId
          : null;
      if (id === null) {
        throw new DomainError('MUSIC_INVALID_URL', 'Esse link do YouTube não é válido.');
      }
      const current = this.store.get(cmd.channelId);
      if (current && current.queue.length >= this.config.maxQueueSize) {
        throw new DomainError('MUSIC_QUEUE_FULL', 'A fila está cheia (máximo de 30 músicas).', {
          maxQueueSize: this.config.maxQueueSize,
        });
      }
      if (current && isTrackInRoom(current, id)) {
        throw new DomainError('MUSIC_ALREADY_IN_QUEUE', 'Esta música já está na fila da sala.');
      }
      return id;
    });

    const profile = await this.userProfiles.findPublicById(cmd.userId);
    const displayName = sanitizeMusicText(profile?.displayName, 120, cmd.userId);

    let inspection = this.getRecentSearchInspection(trackId);
    if (!inspection) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.config.metadataTimeoutMs);
      timer.unref?.();
      try {
        inspection = await this.provider.inspect(trackId, { signal: controller.signal });
      } catch (error) {
        if (
          this.playbackMode === 'client_sync' &&
          isProviderUnavailableError(error, controller.signal)
        ) {
          inspection = this.buildFallbackClientSyncInspection(trackId);
        } else {
          if (isCancellation(error, controller.signal)) {
            throw new DomainError('MUSIC_PROVIDER_UNAVAILABLE', PROVIDER_UNAVAILABLE_MESSAGE);
          }
          throw toSafeDomainError(error);
        }
      } finally {
        clearTimeout(timer);
      }
    }

    if (inspection.isLive) {
      throw new DomainError(
        'MUSIC_LIVESTREAM_UNSUPPORTED',
        'Transmissões ao vivo não são suportadas no momento.',
      );
    }
    if (!inspection.isAvailable) {
      throw new DomainError('MUSIC_TRACK_NOT_AVAILABLE', 'Este vídeo não está disponível.');
    }
    const minDurationValid =
      this.playbackMode === 'client_sync'
        ? inspection.durationSec >= 0
        : inspection.durationSec > 0;
    if (
      !Number.isFinite(inspection.durationSec) ||
      !Number.isInteger(inspection.durationSec) ||
      !minDurationValid
    ) {
      throw new DomainError('MUSIC_TRACK_NOT_AVAILABLE', 'Este vídeo não está disponível.');
    }
    if (inspection.durationSec > this.config.maxTrackDurationSec) {
      throw new DomainError(
        'MUSIC_TRACK_TOO_LONG',
        'Este vídeo é muito longo para tocar na sala.',
        { maxDurationSec: this.config.maxTrackDurationSec },
      );
    }

    const addedTrack: MusicTrackDto = {
      id: trackId,
      source: 'youtube',
      title: sanitizeMusicText(inspection.title, 300, 'Sem título'),
      channelName: sanitizeMusicText(inspection.channelName, 200, 'YouTube'),
      durationSec: inspection.durationSec,
      thumbnailUrl: thumbnailUrlFor(trackId),
      requestedBy: { id: cmd.userId, displayName },
      addedAtMs: this.clock.nowMs(),
    };

    const { state, pending } = await this.withRoomLock(cmd.channelId, () => {
      this.assertMember(cmd.channelId, cmd.userId);
      const existing = this.store.get(cmd.channelId) ?? createEmptyMusicRoom(cmd.channelId);
      if (existing.queue.length >= this.config.maxQueueSize) {
        throw new DomainError('MUSIC_QUEUE_FULL', 'A fila está cheia (máximo de 30 músicas).', {
          maxQueueSize: this.config.maxQueueSize,
        });
      }
      if (isTrackInRoom(existing, trackId)) {
        throw new DomainError('MUSIC_ALREADY_IN_QUEUE', 'Esta música já está na fila da sala.');
      }

      const next = cloneMusicRoom(existing);
      next.queue = [...existing.queue, addedTrack];
      let pending: PendingLoad | null = null;

      if (existing.status === 'idle') {
        const promoted = this.promoteNextLocked(cmd.channelId, {
          ...next,
          revision: existing.revision,
        });
        this.commit(cmd.channelId, promoted.record);
        if (promoted.record.status === 'playing') {
          this.scheduleTrackEndLocked(promoted.record);
        }
        pending = promoted.pending;
      } else {
        next.revision = existing.revision + 1;
        this.commit(cmd.channelId, next);
      }

      return { state: this.broadcast(cmd.channelId), pending };
    });

    if (pending) {
      void this.prepareCurrent(cmd.channelId, pending.trackId, pending.loadId, pending.signal);
    }

    return { state, addedTrack };
  }

  async pause(channelId: string, userId: string): Promise<MusicActionAckData> {
    const state = await this.withRoomLock(channelId, () => {
      this.assertMember(channelId, userId);
      const current = this.store.get(channelId);
      if (!current || current.status === 'idle' || current.status === 'loading') {
        throw new DomainError('MUSIC_NOT_PLAYING', 'Nenhuma música está tocando agora.');
      }
      if (current.status === 'paused') {
        if (!current.prepared || current.lastError !== null) {
          throw new DomainError('MUSIC_NOT_PLAYING', 'Nenhuma música está tocando agora.');
        }
        return this.snapshot(channelId);
      }

      const next = cloneMusicRoom(current);
      const position = positionMsOf(current, this.clock.nowMs());
      next.status = 'paused';
      next.startedAtServerMs = null;
      next.pausedPositionMs = position;
      next.revision = current.revision + 1;
      this.runtime.cancelTrackEnd(channelId);
      this.commit(channelId, next);
      return this.broadcast(channelId);
    });
    return { state };
  }

  async resume(channelId: string, userId: string): Promise<MusicActionAckData> {
    const { state, pending } = await this.withRoomLock(channelId, () => {
      this.assertMember(channelId, userId);
      const current = this.store.get(channelId);
      if (!current || current.status === 'idle' || current.status === 'loading') {
        throw new DomainError('MUSIC_NOT_PLAYING', 'Nenhuma música está tocando agora.');
      }
      if (current.status === 'playing') {
        return { state: this.snapshot(channelId), pending: null };
      }

      const next = cloneMusicRoom(current);
      next.revision = current.revision + 1;

      if (this.playbackMode === 'server_stream' && (!current.prepared || current.lastError !== null)) {
        next.status = 'loading';
        next.prepared = false;
        next.pausedPositionMs = null;
        next.lastError = null;
        next.audioMimeType = null;
        const handle = this.runtime.beginLoad(channelId);
        next.activeLoadId = handle.loadId;
        this.commit(channelId, next);
        const dto = this.broadcast(channelId);
        return {
          state: dto,
          pending: {
            trackId: next.currentTrack?.id ?? '',
            loadId: handle.loadId,
            signal: handle.signal,
          },
        };
      }

      next.status = 'playing';
      next.prepared = true;
      next.startedAtServerMs = this.clock.nowMs() - (current.pausedPositionMs ?? 0);
      next.pausedPositionMs = null;
      next.lastError = null;
      this.commit(channelId, next);
      this.scheduleTrackEndLocked(next);
      return { state: this.broadcast(channelId), pending: null };
    });

    if (pending && pending.trackId.length > 0) {
      void this.prepareCurrent(channelId, pending.trackId, pending.loadId, pending.signal);
    }
    return { state };
  }

  async seek(
    channelId: string,
    userId: string,
    positionMs: number,
  ): Promise<MusicActionAckData> {
    const { state, pending } = await this.withRoomLock(channelId, () => {
      this.assertMember(channelId, userId);
      const current = this.store.get(channelId);
      if (
        !current ||
        !current.prepared ||
        (current.status !== 'playing' && current.status !== 'paused')
      ) {
        throw new DomainError('MUSIC_NOT_PLAYING', 'Nenhuma música está tocando agora.');
      }
      const durationMs = durationMsOf(current.currentTrack);
      const maxSeekMs =
        durationMs > 0 ? durationMs : this.config.maxTrackDurationSec * 1000;
      if (
        !Number.isInteger(positionMs) ||
        positionMs < 0 ||
        positionMs > maxSeekMs
      ) {
        throw new DomainError('MUSIC_INVALID_SEEK', 'Posição de busca inválida.');
      }

      if (durationMs > 0 && positionMs >= durationMs) {
        const promoted = this.promoteNextLocked(channelId, current);
        this.commit(channelId, promoted.record);
        if (promoted.record.status === 'playing') {
          this.scheduleTrackEndLocked(promoted.record);
        }
        return { state: this.broadcast(channelId), pending: promoted.pending };
      }

      const next = cloneMusicRoom(current);
      next.revision = current.revision + 1;
      if (current.status === 'playing') {
        next.startedAtServerMs = this.clock.nowMs() - positionMs;
        next.pausedPositionMs = null;
        this.commit(channelId, next);
        this.scheduleTrackEndLocked(next);
      } else {
        next.pausedPositionMs = positionMs;
        this.commit(channelId, next);
      }
      return { state: this.broadcast(channelId), pending: null };
    });

    if (pending) {
      void this.prepareCurrent(channelId, pending.trackId, pending.loadId, pending.signal);
    }
    return { state };
  }

  async skip(channelId: string, userId: string): Promise<MusicActionAckData> {
    const { state, pending } = await this.withRoomLock(channelId, () => {
      this.assertMember(channelId, userId);
      const current = this.store.get(channelId);
      if (!current || current.status === 'idle') {
        return { state: this.snapshot(channelId), pending: null };
      }
      const promoted = this.promoteNextLocked(channelId, current);
      this.commit(channelId, promoted.record);
      if (promoted.record.status === 'playing') {
        this.scheduleTrackEndLocked(promoted.record);
      }
      return { state: this.broadcast(channelId), pending: promoted.pending };
    });
    if (pending) {
      void this.prepareCurrent(channelId, pending.trackId, pending.loadId, pending.signal);
    }
    return { state };
  }

  async removeFromQueue(
    channelId: string,
    userId: string,
    trackId: string,
  ): Promise<MusicQueueRemoveAckData> {
    const state = await this.withRoomLock(channelId, () => {
      this.assertMember(channelId, userId);
      const current = this.store.get(channelId);
      const index = current?.queue.findIndex((item) => item.id === trackId) ?? -1;
      if (index < 0) {
        throw new DomainError('MUSIC_TRACK_NOT_IN_QUEUE', 'Esta música não está na fila.');
      }
      const next = cloneMusicRoom(current as MusicRoomRecord);
      next.queue = [...current!.queue];
      next.queue.splice(index, 1);
      next.revision = current!.revision + 1;
      this.commit(channelId, next);
      return this.broadcast(channelId);
    });
    return { state, removedTrackId: trackId };
  }

  async stop(channelId: string, userId: string): Promise<MusicActionAckData> {
    const state = await this.withRoomLock(channelId, async () => {
      this.assertMember(channelId, userId);
      const current = this.store.get(channelId);
      if (!current) {
        return this.snapshot(channelId);
      }
      this.runtime.disposeRoom(channelId);
      const next = createEmptyMusicRoom(channelId);
      next.revision = current.revision + 1;
      this.commit(channelId, next);
      await this.cache.releaseRoom(channelId, { evictUnleased: true });
      return this.broadcast(channelId);
    });
    return { state };
  }

  async handleTrackEnded(input: {
    channelId: string;
    expectedTrackId: string;
    expectedStartedAtServerMs: number;
  }): Promise<void> {
    const { pending } = await this.withRoomLock(input.channelId, () => {
      const current = this.store.get(input.channelId);
      if (
        !current ||
        current.status !== 'playing' ||
        current.currentTrack?.id !== input.expectedTrackId ||
        current.startedAtServerMs !== input.expectedStartedAtServerMs
      ) {
        return { pending: null };
      }
      const durationMs = durationMsOf(current.currentTrack);
      if (durationMs <= 0) {
        return { pending: null };
      }
      const endAtMs = current.startedAtServerMs + durationMs;
      if (this.clock.nowMs() < endAtMs) {
        this.runtime.scheduleTrackEnd({
          channelId: input.channelId,
          trackId: input.expectedTrackId,
          startedAtServerMs: input.expectedStartedAtServerMs,
          atServerMs: endAtMs,
          onDue: () =>
            this.handleTrackEnded({
              channelId: input.channelId,
              expectedTrackId: input.expectedTrackId,
              expectedStartedAtServerMs: input.expectedStartedAtServerMs,
            }),
        });
        return { pending: null };
      }
      const promoted = this.promoteNextLocked(input.channelId, current);
      this.commit(input.channelId, promoted.record);
      if (promoted.record.status === 'playing') {
        this.scheduleTrackEndLocked(promoted.record);
      }
      this.broadcast(input.channelId);
      return { pending: promoted.pending };
    });
    if (pending) {
      void this.prepareCurrent(input.channelId, pending.trackId, pending.loadId, pending.signal);
    }
  }

  async cleanupEmptyRoom(channelId: string): Promise<void> {
    await this.withRoomLock(channelId, async () => {
      this.runtime.disposeRoom(channelId);
      this.store.delete(channelId);
      await this.cache.releaseRoom(channelId, { evictUnleased: true });
    });
  }

  async resolveStream(
    channelId: string,
    trackId: string,
  ): Promise<Awaited<ReturnType<MusicAudioCachePort['resolve']>> & object> {
    const record = this.store.get(channelId);
    if (!record || record.currentTrack?.id !== trackId) {
      throw new DomainError('MUSIC_TRACK_NOT_FOUND', 'Esta música não está mais disponível.');
    }
    if (!record.prepared || (record.status !== 'playing' && record.status !== 'paused')) {
      throw new DomainError('MUSIC_AUDIO_NOT_READY', 'O áudio ainda está sendo preparado.');
    }
    const prepared = await this.cache.resolve(trackId);
    if (!prepared) {
      throw new DomainError('MUSIC_TRACK_NOT_FOUND', 'Esta música não está mais disponível.');
    }
    return prepared;
  }

  private async prepareCurrent(
    channelId: string,
    trackId: string,
    loadId: string,
    signal: AbortSignal,
  ): Promise<void> {
    const currentRecord = this.store.get(channelId);
    const durationSec = currentRecord?.currentTrack?.durationSec ?? 0;

    try {
      const prepared = await this.cache.prepare({
        trackId,
        leaseOwnerId: channelId,
        durationSec,
        expectedDurationMs: durationSec * 1000,
        signal,
        download: (stagingDir, downloadSignal) =>
          this.provider.downloadAudio({
            trackId,
            stagingDir,
            maxBytes: this.config.maxAudioBytes,
            signal: downloadSignal,
          }),
      });

      await this.withRoomLock(channelId, () => {
        const current = this.store.get(channelId);
        if (
          !current ||
          !this.runtime.isCurrentLoad(channelId, loadId) ||
          current.status !== 'loading' ||
          current.activeLoadId !== loadId ||
          current.currentTrack?.id !== trackId
        ) {
          this.cache.releaseLease(trackId, channelId);
          void this.cache.releaseRoom(channelId, { evictUnleased: true });
          return;
        }
        const next = cloneMusicRoom(current);
        next.status = 'playing';
        next.prepared = true;
        next.audioMimeType = prepared.mimeType;
        next.startedAtServerMs = this.clock.nowMs();
        next.pausedPositionMs = null;
        next.lastError = null;
        next.revision = current.revision + 1;
        this.commit(channelId, next);
        this.scheduleTrackEndLocked(next);
        this.broadcast(channelId);
      });
    } catch (error) {
      if (isCancellation(error, signal) || !this.runtime.isCurrentLoad(channelId, loadId)) {
        return;
      }
      const safe = toSafeDomainError(error);
      const code =
        safe.code === 'MUSIC_PROVIDER_UNAVAILABLE' ||
        safe.code === 'MUSIC_TRACK_NOT_AVAILABLE' ||
        safe.code === 'MUSIC_LIVESTREAM_UNSUPPORTED' ||
        safe.code === 'MUSIC_TRACK_TOO_LONG' ||
        safe.code === 'MUSIC_AUDIO_TOO_LARGE'
          ? safe.code
          : 'MUSIC_PROVIDER_UNAVAILABLE';
      await this.withRoomLock(channelId, () => {
        const current = this.store.get(channelId);
        if (
          !current ||
          !this.runtime.isCurrentLoad(channelId, loadId) ||
          current.status !== 'loading' ||
          current.currentTrack?.id !== trackId
        ) {
          return;
        }
        this.cache.releaseLease(trackId, channelId);
        this.runtime.cancelTrackEnd(channelId);
        const next = cloneMusicRoom(current);
        next.status = 'paused';
        next.prepared = false;
        next.pausedPositionMs = 0;
        next.startedAtServerMs = null;
        next.lastError = {
          code,
          message: safe.message,
          occurredAtMs: this.clock.nowMs(),
        };
        next.revision = current.revision + 1;
        this.commit(channelId, next);
        this.broadcast(channelId);
      });
    } finally {
      this.runtime.endLoad(channelId, loadId);
    }
  }
}