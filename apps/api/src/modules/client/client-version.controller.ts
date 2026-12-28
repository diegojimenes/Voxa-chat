import { Controller, Get, Query } from '@nestjs/common';

@Controller('client')
export class ClientVersionController {
  @Get('version')
  getVersion(@Query('client') client?: string) {
    if (client?.trim().toLowerCase() === 'tauri') {
      return {
        requiredVersion: process.env.VOXA_TAURI_REQUIRED_VERSION ?? null,
        downloadUrl: process.env.VOXA_TAURI_DOWNLOAD_URL ?? null,
        blocking: process.env.VOXA_TAURI_UPDATE_BLOCKING === 'true',
      };
    }

    return {
      requiredVersion: process.env.VOXA_CLIENT_REQUIRED_VERSION ?? null,
      downloadUrl: process.env.VOXA_CLIENT_DOWNLOAD_URL ?? null,
      blocking: process.env.VOXA_CLIENT_UPDATE_BLOCKING === 'true',
    };
  }
}
