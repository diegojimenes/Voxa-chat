import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import { User } from './user.entity';

describe('User domain entity', () => {
  it('normalizes username and email and excludes passwordHash from views', () => {
    const user = User.create({
      id: '11111111-1111-4111-8111-111111111111',
      username: '  Diego_Dev ',
      displayName: '  Diego Jimenes ',
      email: '  DIEGO@Exemplo.COM ',
      passwordHash: 'scrypt$hash',
      nowIso: '2026-12-23T12:00:00.000Z',
    });

    expect(user.username).toBe('diego_dev');
    expect(user.displayName).toBe('Diego Jimenes');
    expect(user.email).toBe('diego@exemplo.com');

    const publicView = user.toPublicView(true);
    expect(publicView).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      username: 'diego_dev',
      displayName: 'Diego Jimenes',
      avatarUrl: null,
      bio: null,
      online: true,
    });
    expect('passwordHash' in publicView).toBe(false);

    const privateView = user.toPrivateView(false);
    expect(privateView.email).toBe('diego@exemplo.com');
    expect('passwordHash' in privateView).toBe(false);
  });

  it('rejects invalid username and invalid avatar URL', () => {
    expect(() =>
      User.create({
        id: '11111111-1111-4111-8111-111111111111',
        username: 'ab',
        displayName: 'Diego',
        email: 'diego@exemplo.com',
        passwordHash: 'scrypt$hash',
        nowIso: '2026-12-23T12:00:00.000Z',
      }),
    ).toThrow(DomainError);

    const user = User.create({
      id: '11111111-1111-4111-8111-111111111111',
      username: 'diego',
      displayName: 'Diego',
      email: 'diego@exemplo.com',
      passwordHash: 'scrypt$hash',
      nowIso: '2026-12-23T12:00:00.000Z',
    });

    expect(() =>
      user.updateProfile({
        avatarUrl: 'javascript:alert(1)',
        nowIso: '2026-12-23T12:05:00.000Z',
      }),
    ).toThrow(DomainError);
  });
});
