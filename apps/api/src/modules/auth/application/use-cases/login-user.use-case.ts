import type { AuthResponseDto, LoginRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { UserConnectionReaderPort } from '../../../connections/domain/ports/user-connection-reader.port';
import type { PasswordHasherPort } from '../../domain/ports/password-hasher.port';
import type { TokenServicePort } from '../../domain/ports/token-service.port';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import type { UserRepository } from '../../domain/repositories/user.repository';

const DUMMY_SCRYPT_HASH =
  'scrypt$32768$8$1$0123456789abcdef0123456789abcdef$0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

export class LoginUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly tokenService: TokenServicePort,
    private readonly presence: PresenceReaderPort,
    private readonly follows?: UserFollowRepository,
    private readonly connections?: UserConnectionReaderPort,
  ) {}

  async execute(input: LoginRequestDto): Promise<AuthResponseDto> {
    const normalizedIdentifier = input.identifier.trim().toLowerCase();
    const user = await this.users.findByIdentifier(normalizedIdentifier);

    if (!user) {
      await this.passwordHasher.verify(input.password, DUMMY_SCRYPT_HASH);
      throw new DomainError('INVALID_CREDENTIALS', 'Credenciais invalidas.');
    }

    const passwordValid = await this.passwordHasher.verify(
      input.password,
      user.passwordHash,
    );
    if (!passwordValid) {
      throw new DomainError('INVALID_CREDENTIALS', 'Credenciais invalidas.');
    }

    const [accessToken, counts, connectionsCount] = await Promise.all([
      this.tokenService.sign({ sub: user.id, username: user.username }),
      this.follows ? this.follows.getCounts(user.id) : Promise.resolve({ followersCount: 0, followingCount: 0 }),
      this.connections ? this.connections.countAccepted(user.id) : Promise.resolve(0),
    ]);

    return {
      accessToken,
      user: {
        ...user.toPrivateView(this.presence.isOnline(user.id)),
        followersCount: counts.followersCount,
        followingCount: counts.followingCount,
        connectionsCount,
      },
    };
  }
}
