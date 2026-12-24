import { Module } from '@nestjs/common';
import { AuthModule } from './modules/auth/auth.module';
import { CORE_FEATURE_MODULES } from './modules/core.feature';
import { MUSIC_FEATURE_MODULES } from './modules/music.feature';
import { SOUNDPAD_FEATURE_MODULES } from './modules/soundpad.feature';
import { VOICE_FEATURE_MODULES } from './modules/voice.feature';
import { DatabaseModule } from './shared/infrastructure/database/database.module';
import { RealtimeModule } from './shared/infrastructure/realtime/realtime.module';
import { HealthController } from './shared/presentation/health.controller';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    RealtimeModule,
    ...CORE_FEATURE_MODULES,
    ...VOICE_FEATURE_MODULES,
    ...MUSIC_FEATURE_MODULES,
    ...SOUNDPAD_FEATURE_MODULES,
  ],
  controllers: [HealthController],
})
export class AppModule {}
