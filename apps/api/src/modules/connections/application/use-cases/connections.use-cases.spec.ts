import { describe, expect, it, vi } from 'vitest';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import {
  canonicalConnectionPair,
  type UserConnection,
} from '../../domain/entities/user-connection.entity';
import type { UserConnectionRepository } from '../../domain/repositories/user-connection.repository';
import { AcceptConnectionUseCase } from './accept-connection.use-case';
import { DeclineConnectionUseCase } from './decline-connection.use-case';
import { RemoveConnectionUseCase } from './remove-connection.use-case';
import { RequestConnectionUseCase } from './request-connection.use-case';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const CONN_ID = '33333333-3333-4333-8333-333333333333';

describe('Connections use cases', () => {
  function setup() {
    let nowMs = Date.parse('2026-12-24T10:00:00.000Z');
    const clock: ClockPort = {
      now: () => new Date(nowMs),
      nowIso: () => new Date(nowMs).toISOString(),
      nowMs: () => nowMs,
    };
    const advanceMs = (ms: number) => {
      nowMs += ms;
    };

    const byId = new Map<string, UserConnection>();
    const repo: UserConnectionRepository = {
      findById: async (id) => byId.get(id) ?? null,
      findByPair: async (a, b) => repo.findByPairSync(a, b),
      findByPairSync: (a, b) => {
        const [uA, uB] = canonicalConnectionPair(a, b);
        for (const c of byId.values()) {
          if (c.userAId === uA && c.userBId === uB) return c;
        }
        return null;
      },
      listForUser: async (u) => [...byId.values()].filter((c) => c.hasParticipant(u)),
      countAccepted: async (u) =>
        [...byId.values()].filter((c) => c.hasParticipant(u) && c.status === 'ACCEPTED').length,
      saveSync: (c) => {
        byId.set(c.id, c);
      },
      updateSync: (c) => {
        byId.set(c.id, c);
      },
      deleteByIdSync: (id) => byId.delete(id),
    };

    const profiles: UserProfileReaderPort = {
      findPublicById: async (id) => ({
        id,
        username: id === U1 ? 'alice' : 'bruno',
        displayName: id === U1 ? 'Alice' : 'Bruno',
        avatarUrl: null,
        online: true,
      }),
      findPublicByIds: async () => new Map(),
    };
    const uow: UnitOfWorkPort = {
      runInTransaction: async <T>(fn: () => T | Promise<T>) => fn(),
    };
    const ids: IdGeneratorPort = { generate: () => CONN_ID };
    const emitToUser = vi.fn();
    const realtime = { emitToUser } as unknown as RealtimeEmitterPort;

    return {
      advanceMs,
      emitToUser,
      request: new RequestConnectionUseCase(repo, profiles, uow, ids, clock, realtime, 86_400_000),
      accept: new AcceptConnectionUseCase(repo, profiles, uow, clock, realtime),
      decline: new DeclineConnectionUseCase(repo, profiles, uow, clock, realtime),
      remove: new RemoveConnectionUseCase(repo, uow, clock, realtime),
    };
  }

  it('auto-accepts mutual requests and enforces 24h cooldown after decline', async () => {
    const s = setup();
    const r1 = await s.request.execute(U1, U2);
    expect(r1.connection.viewerStatus).toBe('PENDING_SENT');

    // Mutual request from U2 -> auto-accepts!
    const r2 = await s.request.execute(U2, U1);
    expect(r2.connection.status).toBe('ACCEPTED');
    expect(r2.connection.viewerStatus).toBe('CONNECTED');

    // Remove and re-request, then decline
    await s.remove.execute(U1, CONN_ID);
    await s.request.execute(U1, U2);
    const dec = await s.decline.execute(U2, CONN_ID);
    expect(dec.connection.status).toBe('DECLINED');

    // U1 blocked by 24h cooldown
    await expect(s.request.execute(U1, U2)).rejects.toMatchObject({
      code: 'CONNECTION_REQUEST_COOLDOWN',
    });

    // After 24h+ U1 can request again
    s.advanceMs(86_400_001);
    const reopened = await s.request.execute(U1, U2);
    expect(reopened.connection.status).toBe('PENDING');
  });
});
