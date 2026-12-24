import { describe, expect, it } from 'vitest';
import {
  canonicalConnectionPair,
  UserConnection,
} from './user-connection.entity';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const CONN_ID = '33333333-3333-4333-8333-333333333333';

describe('UserConnection entity', () => {
  it('orders canonical pair userAId < userBId and rejects self-connection', () => {
    expect(canonicalConnectionPair(U2, U1)).toEqual([U1, U2]);
    expect(() => canonicalConnectionPair(U1, U1)).toThrow(/consigo mesmo/i);
  });

  it('computes viewerStatus across PENDING, ACCEPTED and DECLINED transitions', () => {
    const pending = UserConnection.createPending({
      id: CONN_ID,
      requesterId: U2,
      targetUserId: U1,
      source: 'CONNECTION',
      nowIso: '2026-12-24T10:00:00.000Z',
    });
    expect(pending.userAId).toBe(U1);
    expect(pending.userBId).toBe(U2);
    expect(pending.getViewerStatus(U2)).toBe('PENDING_SENT');
    expect(pending.getViewerStatus(U1)).toBe('PENDING_RECEIVED');

    const accepted = pending.accept('2026-12-24T10:05:00.000Z');
    expect(accepted.getViewerStatus(U1)).toBe('CONNECTED');
    expect(accepted.getViewerStatus(U2)).toBe('CONNECTED');
    expect(accepted.acceptedAt).toBe('2026-12-24T10:05:00.000Z');

    const declined = pending.decline(U1, '2026-12-24T10:06:00.000Z');
    expect(declined.status).toBe('DECLINED');
    expect(declined.declinedBy).toBe(U1);
    expect(declined.getViewerStatus(U1)).toBe('NONE');
    expect(declined.getViewerStatus(U2)).toBe('NONE');
  });
});
