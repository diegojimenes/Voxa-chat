import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import {
  SOUNDPAD_WS_EVENTS,
  soundpadPlayAckDataSchema,
  soundpadPlayPayloadSchema,
} from '@voxa/contracts';
import type { ZodType, ZodTypeDef } from 'zod';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import {
  WsHandlerRegistry,
  type WsEventContext,
} from '../../../shared/infrastructure/realtime/ws-handler.registry';
import { PlaySoundpadSoundUseCase } from '../application/use-cases/play-soundpad-sound.use-case';

function parseWsPayload<T>(schema: ZodType<T, ZodTypeDef, unknown>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new DomainError(
      'VALIDATION_ERROR',
      issues[0]?.message ?? 'Payload de soundpad inválido.',
      { issues },
    );
  }
  return result.data;
}

@Injectable()
export class SoundpadWsHandler implements OnModuleInit {
  constructor(
    @Inject(WsHandlerRegistry)
    private readonly wsRegistry: WsHandlerRegistry,
    @Inject(PlaySoundpadSoundUseCase)
    private readonly playSound: PlaySoundpadSoundUseCase,
  ) {}

  onModuleInit(): void {
    this.wsRegistry.register({
      name: 'soundpad',
      events: {
        [SOUNDPAD_WS_EVENTS.PLAY]: async (ctx: WsEventContext) => {
          const payload = parseWsPayload(soundpadPlayPayloadSchema, ctx.payload);
          const ack = await this.playSound.execute({
            channelId: payload.channelId,
            userId: ctx.user.userId,
            soundId: payload.soundId,
          });
          return soundpadPlayAckDataSchema.parse(ack);
        },
      },
    });
  }
}
