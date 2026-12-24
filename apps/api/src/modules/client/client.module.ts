import { Module } from '@nestjs/common';
import { ClientVersionController } from './client-version.controller';
@Module({ controllers: [ClientVersionController] })
export class ClientModule {}
