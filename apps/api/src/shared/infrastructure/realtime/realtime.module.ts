import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../../../modules/auth/auth.module';
import { PRESENCE_READER_PORT } from '../../domain/ports/presence-reader.port';
import { REALTIME_EMITTER_PORT } from '../../domain/ports/realtime-emitter.port';
import { AppGateway } from './app.gateway';
import { PresenceStore } from './presence.store';
import { SqlitePresenceAudienceService } from './sqlite-presence-audience.service';
import { WsHandlerRegistry } from './ws-handler.registry';

@Global()
@Module({
  imports: [AuthModule],
  providers: [
    PresenceStore,
    {
      provide: PRESENCE_READER_PORT,
      useExisting: PresenceStore,
    },
    SqlitePresenceAudienceService,
    WsHandlerRegistry,
    AppGateway,
    {
      provide: REALTIME_EMITTER_PORT,
      useExisting: AppGateway,
    },
  ],
  exports: [
    PresenceStore,
    PRESENCE_READER_PORT,
    WsHandlerRegistry,
    AppGateway,
    REALTIME_EMITTER_PORT,
  ],
})
export class RealtimeModule {}
