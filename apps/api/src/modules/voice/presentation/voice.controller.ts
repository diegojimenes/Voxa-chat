import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import type { IceServersResponseDto, VoiceRoomStateDto } from '@voxa/contracts';
import { z } from 'zod';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { GetIceServersUseCase } from '../application/use-cases/get-ice-servers.use-case';
import { GetVoiceRoomStateUseCase } from '../application/use-cases/get-voice-room-state.use-case';

const channelIdParamSchema = z.string().uuid('ID do canal invalido.');

@Controller()
@UseGuards(JwtAuthGuard)
export class VoiceController {
  constructor(
    @Inject(GetIceServersUseCase)
    private readonly getIceServersUseCase: GetIceServersUseCase,
    @Inject(GetVoiceRoomStateUseCase)
    private readonly getVoiceRoomStateUseCase: GetVoiceRoomStateUseCase,
  ) {}

  @Get('voice/ice-servers')
  getIceServers(): IceServersResponseDto {
    return this.getIceServersUseCase.execute();
  }

  @Get('channels/:channelId/voice-state')
  async getVoiceState(
    @Param('channelId', new ZodValidationPipe(channelIdParamSchema))
    channelId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<VoiceRoomStateDto> {
    return this.getVoiceRoomStateUseCase.execute(channelId, user.userId);
  }
}
