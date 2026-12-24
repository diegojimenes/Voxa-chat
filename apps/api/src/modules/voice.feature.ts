import type { DynamicModule, ForwardReference, Type } from '@nestjs/common';
import { VoiceModule } from './voice/voice.module';

type NestModuleImport =
  | Type<unknown>
  | DynamicModule
  | Promise<DynamicModule>
  | ForwardReference;

/**
 * Extension point owned by Dev FullStack Senior in Wave 2B.
 */
export const VOICE_FEATURE_MODULES: NestModuleImport[] = [VoiceModule];
