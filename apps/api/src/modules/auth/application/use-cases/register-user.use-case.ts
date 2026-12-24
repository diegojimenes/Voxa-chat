import type { AuthResponseDto, RegisterRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import { User } from '../../domain/entities/user.entity';
import type { PasswordHasherPort } from '../../domain/ports/password-hasher.port';
import type { TokenServicePort } from '../../domain/ports/token-service.port';
import type { UserRepository } from '../../domain/repositories/user.repository';
import type { InvitationCodeRepository } from '../../domain/repositories/invitation-code.repository';

export class RegisterUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly passwordHasher: PasswordHasherPort,
    private readonly tokenService: TokenServicePort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly invitations: InvitationCodeRepository,
  ) {}

  async execute(input: RegisterRequestDto): Promise<AuthResponseDto> {
    const inviteHash = createHash('sha256').update(input.inviteCode).digest('hex');
    const normalizedUsername = User.normalizeUsername(input.username);
    const normalizedEmail = User.normalizeEmail(input.email);

    if (input.password.length < 8) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'A senha deve ter pelo menos 8 caracteres.',
      );
    }

    const existingUsername = await this.users.findByUsername(normalizedUsername);
    if (existingUsername) {
      throw new DomainError('USERNAME_TAKEN', 'Este @username ja esta em uso.');
    }

    const existingEmail = await this.users.findByEmail(normalizedEmail);
    if (existingEmail) {
      throw new DomainError('EMAIL_TAKEN', 'Este e-mail ja esta cadastrado.');
    }

    const invitationAccepted = await this.invitations.consume(inviteHash, this.clock.nowIso());
    if (!invitationAccepted) {
      throw new DomainError('INVALID_INVITE_CODE', 'Convite inválido ou já utilizado.');
    }

    const passwordHash = await this.passwordHasher.hash(input.password);
    const user = User.create({
      id: this.idGenerator.generate(),
      username: normalizedUsername,
      displayName: input.displayName,
      email: normalizedEmail,
      passwordHash,
      nowIso: this.clock.nowIso(),
    });

    await this.users.save(user);

    const accessToken = await this.tokenService.sign({
      sub: user.id,
      username: user.username,
    });

    return {
      accessToken,
      user: {
        ...user.toPrivateView(false),
        followersCount: 0,
        followingCount: 0,
        connectionsCount: 0,
      },
    };
  }
}
import { createHash } from 'node:crypto';
