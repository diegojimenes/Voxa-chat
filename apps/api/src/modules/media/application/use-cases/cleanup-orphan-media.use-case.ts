import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { MediaStoragePort } from '../../domain/ports/media-storage.port';
import type { MediaAssetRepository } from '../../domain/repositories/media-asset.repository';

const DEFAULT_ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export class CleanupOrphanMediaUseCase {
  constructor(
    private readonly mediaAssets: MediaAssetRepository,
    private readonly mediaStorage: MediaStoragePort,
    private readonly clock: ClockPort,
  ) {}

  async execute(maxAgeMs = DEFAULT_ORPHAN_MAX_AGE_MS): Promise<number> {
    const cutoffIso = new Date(this.clock.nowMs() - maxAgeMs).toISOString();
    const orphanKeys = await this.mediaAssets.listUnreferencedOlderThan(cutoffIso, 100);
    let removed = 0;
    for (const key of orphanKeys) {
      await this.mediaAssets.deleteByKey(key);
      await this.mediaStorage.delete(key).catch(() => undefined);
      removed++;
    }
    return removed;
  }
}
