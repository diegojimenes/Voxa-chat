import type { AuthResponseDto, LoginRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { PasswordHasherPort } from '../../domain/ports/password-hasher.port';
import type { TokenServicePort } from '../../domain/ports/token-service.port';
import type { UserRepository } from '../../domain/repositories/user.repository';

export class LoginUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly tokenService: TokenServicePort,
    private readonly presence: PresenceReaderPort,
  ) {}

  async execute(input: LoginRequestDto): Promise<AuthResponseDto> {
    const normalizedIdentifier = input.identifier.trim().toLowerCase();
    const user = await this.users.findByIdentifier(normalizedIdentifier);

    if (!user) {
      throw new DomainError('INVALID_CREDENTIALS', 'Credenciais invalidas.');
    }

    const passwordValid = await this.passwordHasher.verify(
      input.password,
      user.passwordHash,
    );
    if (!passwordValid) {
      throw new DomainError('INVALID_CREDENTIALS', 'Credenciais invalidas.');
    }

    const accessToken = await this.tokenService.sign({
      sub: user.id,
      username: user.username,
    });

    return {
      accessToken,
      user: user.toPrivateView(this.presence.isOnline(user.id)),
    };
  }
}
