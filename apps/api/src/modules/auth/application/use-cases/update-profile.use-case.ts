import type { MeResponseDto, UpdateProfileRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { UserRepository } from '../../domain/repositories/user.repository';

export class UpdateProfileUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly presence: PresenceReaderPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(
    userId: string,
    input: UpdateProfileRequestDto,
  ): Promise<MeResponseDto> {
    const existing = await this.users.findById(userId);
    if (!existing) {
      throw new DomainError('UNAUTHORIZED', 'Usuario nao encontrado.');
    }

    const updated = existing.updateProfile({
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      nowIso: this.clock.nowIso(),
    });

    await this.users.update(updated);

    return {
      user: updated.toPrivateView(this.presence.isOnline(updated.id)),
    };
  }
}
