import type { HttpErrorResponse } from '@voxa/contracts';
import type { NextFunction, Request, Response } from 'express';

export interface RateLimitRule {
  id: string;
  maxRequests: number;
  windowMs: number;
  matches: (method: string, path: string) => boolean;
}

interface CounterEntry {
  count: number;
  resetAt: number;
}

const DEFAULT_RULES: RateLimitRule[] = [
  {
    id: 'auth',
    maxRequests: 10,
    windowMs: 60_000,
    matches: (method, path) =>
      method === 'POST' &&
      (path === '/api/v1/auth/login' || path === '/api/v1/auth/register'),
  },
  {
    id: 'groups-join',
    maxRequests: 10,
    windowMs: 60_000,
    matches: (method, path) => method === 'POST' && path === '/api/v1/groups/join',
  },
  {
    id: 'external-fetch',
    maxRequests: 20,
    windowMs: 60_000,
    matches: (method, path) =>
      (method === 'POST' && path === '/api/v1/feed/link-preview') ||
      (method === 'GET' && path === '/api/v1/music/search'),
  },
  {
    id: 'media-upload',
    maxRequests: 15,
    windowMs: 60_000,
    matches: (method, path) => method === 'POST' && path === '/api/v1/media/upload',
  },
];

const GLOBAL_MAX_REQUESTS = 180;
const GLOBAL_WINDOW_MS = 60_000;
const MAX_BUCKETS = 10_000;

export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, CounterEntry>();

  consume(
    key: string,
    maxRequests: number,
    windowMs: number,
    now = Date.now(),
  ): { allowed: boolean; retryAfterSec: number } {
    if (this.buckets.size > MAX_BUCKETS) {
      this.prune(now);
    }

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      return { allowed: false, retryAfterSec };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  private prune(now: number): void {
    for (const [key, entry] of this.buckets.entries()) {
      if (entry.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}

function resolveClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function sendRateLimitResponse(res: Response, retryAfterSec: number): void {
  res.setHeader('Retry-After', String(retryAfterSec));
  const body: HttpErrorResponse = {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Muitas requisicoes. Tente novamente em instantes.',
    },
  };
  res.status(429).json(body);
}

export function createHttpRateLimiterMiddleware(
  enabled: boolean,
  rules: RateLimitRule[] = DEFAULT_RULES,
): (req: Request, res: Response, next: NextFunction) => void {
  if (!enabled) {
    return (_req, _res, next) => next();
  }

  const limiter = new FixedWindowRateLimiter();

  return (req: Request, res: Response, next: NextFunction) => {
    const rawUrl = req.originalUrl || req.url || '/';
    const path = rawUrl.split('?')[0] ?? '/';
    const method = req.method.toUpperCase();

    if (method === 'OPTIONS' || !path.startsWith('/api/v1/')) {
      next();
      return;
    }

    const ip = resolveClientIp(req);
    const now = Date.now();

    const globalCheck = limiter.consume(
      `global:${ip}`,
      GLOBAL_MAX_REQUESTS,
      GLOBAL_WINDOW_MS,
      now,
    );
    if (!globalCheck.allowed) {
      sendRateLimitResponse(res, globalCheck.retryAfterSec);
      return;
    }

    for (const rule of rules) {
      if (rule.matches(method, path)) {
        const ruleCheck = limiter.consume(
          `${rule.id}:${ip}`,
          rule.maxRequests,
          rule.windowMs,
          now,
        );
        if (!ruleCheck.allowed) {
          sendRateLimitResponse(res, ruleCheck.retryAfterSec);
          return;
        }
        break;
      }
    }

    next();
  };
}
