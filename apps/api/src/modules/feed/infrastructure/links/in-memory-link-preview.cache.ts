import { Inject, Injectable } from '@nestjs/common';
import type { PostEmbedDto } from '@voxa/contracts';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';

interface CacheEntry {
  value: PostEmbedDto;
  expiresAtMs: number;
}

const MAX_CACHE_ENTRIES = 500;

@Injectable()
export class InMemoryLinkPreviewCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly ttlMs: number;

  constructor(@Inject(ENV_CONFIG) env: EnvConfig) {
    this.ttlMs = env.FEED_LINK_PREVIEW_CACHE_TTL_MS;
  }

  get(key: string, nowMs = Date.now()): PostEmbedDto | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAtMs <= nowMs) {
      this.entries.delete(key);
      return null;
    }
    // Refresh LRU order
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: PostEmbedDto, nowMs = Date.now()): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(key, {
      value,
      expiresAtMs: nowMs + this.ttlMs,
    });
  }

  clear(): void {
    this.entries.clear();
  }
}
