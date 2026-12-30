import { describe, expect, it, vi } from 'vitest';
import type { ClockPort } from '../domain/ports/clock.port';
import type { DatabaseHealthPort } from '../domain/ports/database-health.port';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const clock: ClockPort = {
    now: () => new Date('2026-12-30T19:00:00.000Z'),
    nowIso: () => '2026-12-30T19:00:00.000Z',
    nowMs: () => Date.parse('2026-12-30T19:00:00.000Z'),
  };

  it('returns db ok and integer uptimeSec when SQLite responds', () => {
    const dbHealth: DatabaseHealthPort = { ping: vi.fn().mockReturnValue(true) };
    const controller = new HealthController(clock, dbHealth);

    const res = controller.getHealth();
    expect(res.status).toBe('ok');
    expect(res.timestamp).toBe('2026-12-30T19:00:00.000Z');
    expect(res.db).toBe('ok');
    expect(Number.isInteger(res.uptimeSec)).toBe(true);
    expect(res.uptimeSec).toBeGreaterThanOrEqual(0);
  });

  it('returns db error without leaking internal exception when SQLite fails', () => {
    const dbHealth: DatabaseHealthPort = {
      ping: vi.fn(() => {
        throw new Error('SQLITE_CORRUPT internal path /secret/voxa.db');
      }),
    };
    const controller = new HealthController(clock, dbHealth);

    const res = controller.getHealth();
    expect(res.status).toBe('ok');
    expect(res.db).toBe('error');
    expect(JSON.stringify(res)).not.toContain('SQLITE_CORRUPT');
  });
});
