import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../shared/domain/ports/id-generator.port';
import type { PresenceReaderPort } from '../../../shared/domain/ports/presence-reader.port';
import type { RealtimeEmitterPort } from '../../../shared/domain/ports/realtime-emitter.port';
import { User } from '../domain/entities/user.entity';
import type { PasswordHasherPort } from '../domain/ports/password-hasher.port';
import type { TokenPayload, TokenServicePort } from '../domain/ports/token-service.port';
import type { UserRepository } from '../domain/repositories/user.repository';
import type { InvitationCodeRepository } from '../domain/repositories/invitation-code.repository';
import { GetCurrentUserUseCase } from './use-cases/get-current-user.use-case';
import { LoginUserUseCase } from './use-cases/login-user.use-case';
import { LogoutUserUseCase } from './use-cases/logout-user.use-case';
import { RegisterUserUseCase } from './use-cases/register-user.use-case';
import { SearchUsersUseCase } from './use-cases/search-users.use-case';
import { UpdateProfileUseCase } from './use-cases/update-profile.use-case';

class InMemoryUserRepository implements UserRepository {
  private readonly items = new Map<string, User>();

  async findById(id: string): Promise<User | null> {
    return this.items.get(id) ?? null;
  }

  async findByIds(ids: string[]): Promise<User[]> {
    return ids.map((id) => this.items.get(id)).filter((u): u is User => Boolean(u));
  }

  async findByUsername(username: string): Promise<User | null> {
    const norm = username.toLowerCase();
    return Array.from(this.items.values()).find((u) => u.username === norm) ?? null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const norm = email.toLowerCase();
    return Array.from(this.items.values()).find((u) => u.email === norm) ?? null;
  }

  async findByIdentifier(identifier: string): Promise<User | null> {
    const norm = identifier.toLowerCase();
    return (
      Array.from(this.items.values()).find(
        (u) => u.email === norm || u.username === norm,
      ) ?? null
    );
  }

  async search(query: string, excludeUserId: string, limit: number): Promise<User[]> {
    const norm = query.toLowerCase();
    return Array.from(this.items.values())
      .filter(
        (u) =>
          u.id !== excludeUserId &&
          (u.username.includes(norm) || u.displayName.toLowerCase().includes(norm)),
      )
      .slice(0, limit);
  }

  async save(user: User): Promise<void> {
    this.items.set(user.id, user);
  }

  async update(user: User): Promise<void> {
    this.items.set(user.id, user);
  }
}

class FakePasswordHasher implements PasswordHasherPort {
  async hash(plain: string): Promise<string> {
    return `hashed:${plain}`;
  }
  async verify(plain: string, stored: string): Promise<boolean> {
    return stored === `hashed:${plain}`;
  }
}

class FakeTokenService implements TokenServicePort {
  async sign(payload: TokenPayload): Promise<string> {
    return `token:${payload.sub}:${payload.username}`;
  }
  async verify(token: string): Promise<TokenPayload | null> {
    const parts = token.split(':');
    if (parts.length !== 3 || parts[0] !== 'token') return null;
    return { sub: parts[1]!, username: parts[2]! };
  }
}

describe('Auth application use cases (pure unit tests)', () => {
  const clock: ClockPort = {
    now: () => new Date('2026-12-23T12:00:00.000Z'),
    nowIso: () => '2026-12-23T12:00:00.000Z',
    nowMs: () => Date.parse('2026-12-23T12:00:00.000Z'),
  };

  const makeDeps = () => {
    let counter = 0;
    const ids: IdGeneratorPort = {
      generate: () => `00000000-0000-4000-8000-00000000000${++counter}`,
    };
    const onlineSet = new Set<string>();
    const presence: PresenceReaderPort = {
      isOnline: (id) => onlineSet.has(id),
      getOnlineUserIds: () => Array.from(onlineSet),
    };
    const disconnected: string[] = [];
    const invitations: InvitationCodeRepository = {
      create: async () => {},
      createForUser: async () => true,
      countCreatedByUser: async () => 0,
      consume: async () => true,
    };
    const realtime: RealtimeEmitterPort = {
      emitToUser: () => {},
      emitToSocket: () => {},
      emitToGroup: () => {},
      emitToChannel: () => {},
      emitToVoiceRoom: () => {},
      emitToAllAuthenticated: () => {},
      joinSocketToRoom: () => {},
      leaveSocketFromRoom: () => {},
      joinUserSocketsToRoom: () => {},
      leaveUserSocketsFromRoom: () => {},
      disconnectUserSockets: (uid) => disconnected.push(uid),
    };
    return {
      users: new InMemoryUserRepository(),
      hasher: new FakePasswordHasher(),
      tokens: new FakeTokenService(),
      ids,
      presence,
      onlineSet,
      realtime,
      disconnected,
      invitations,
    };
  };

  it('registers user and blocks duplicate username/email case-insensitively', async () => {
    const d = makeDeps();
    const register = new RegisterUserUseCase(d.users, d.hasher, d.tokens, d.ids, clock, d.invitations);

    const res = await register.execute({
      username: 'Marina',
      inviteCode: 'test-invitation-code-1234567890',
      displayName: 'Marina Silva',
      email: 'Marina@Voxa.dev',
      password: 'Password123',
    });

    expect(res.accessToken).toContain('marina');
    expect(res.user.username).toBe('marina');
    expect(res.user.email).toBe('marina@voxa.dev');

    await expect(
      register.execute({
        username: 'MARINA',
        inviteCode: 'test-invitation-code-1234567890',
        displayName: 'Outra',
        email: 'outra@voxa.dev',
        password: 'Password123',
      }),
    ).rejects.toMatchObject({ code: 'USERNAME_TAKEN' });

    await expect(
      register.execute({
        username: 'marina2',
        inviteCode: 'test-invitation-code-1234567890',
        displayName: 'Outra',
        email: 'marina@voxa.dev',
        password: 'Password123',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_TAKEN' });
  });

  it('logs in by email or username and rejects invalid credentials generically', async () => {
    const d = makeDeps();
    const register = new RegisterUserUseCase(d.users, d.hasher, d.tokens, d.ids, clock, d.invitations);
    const login = new LoginUserUseCase(d.users, d.hasher, d.tokens, d.presence);

    await register.execute({
      username: 'lucas',
      inviteCode: 'test-invitation-code-1234567890',
      displayName: 'Lucas',
      email: 'lucas@voxa.dev',
      password: 'Password123',
    });

    const byEmail = await login.execute({
      identifier: 'LUCAS@VOXA.DEV',
      password: 'Password123',
    });
    expect(byEmail.user.username).toBe('lucas');

    const byUsername = await login.execute({
      identifier: 'lucas',
      password: 'Password123',
    });
    expect(byUsername.user.username).toBe('lucas');

    await expect(
      login.execute({ identifier: 'lucas', password: 'WrongPassword' }),
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      login.execute({ identifier: 'naoexiste', password: 'Password123' }),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('updates profile, fetches current user, searches users and disconnects on logout', async () => {
    const d = makeDeps();
    const register = new RegisterUserUseCase(d.users, d.hasher, d.tokens, d.ids, clock, d.invitations);
    const getMe = new GetCurrentUserUseCase(d.users, d.presence);
    const updateProfile = new UpdateProfileUseCase(d.users, d.presence, clock);
    const search = new SearchUsersUseCase(d.users, d.presence);
    const logout = new LogoutUserUseCase(d.realtime);

    const a = await register.execute({
      username: 'camila',
      inviteCode: 'test-invitation-code-1234567890',
      displayName: 'Camila',
      email: 'camila@voxa.dev',
      password: 'Password123',
    });
    const b = await register.execute({
      username: 'diego',
      inviteCode: 'test-invitation-code-1234567890',
      displayName: 'Diego Dev',
      email: 'diego@voxa.dev',
      password: 'Password123',
    });

    d.onlineSet.add(b.user.id);

    const updated = await updateProfile.execute(a.user.id, {
      displayName: 'Camila Costa',
      avatarUrl: 'https://example.com/camila.png',
    });
    expect(updated.user.displayName).toBe('Camila Costa');
    expect(updated.user.avatarUrl).toBe('https://example.com/camila.png');

    const me = await getMe.execute(a.user.id);
    expect(me.user.displayName).toBe('Camila Costa');

    const found = await search.execute(a.user.id, { q: 'die', limit: 10 });
    expect(found.items).toHaveLength(1);
    expect(found.items[0]?.username).toBe('diego');
    expect(found.items[0]?.online).toBe(true);

    await logout.execute(a.user.id);
    expect(d.disconnected).toEqual([a.user.id]);
  });
});
