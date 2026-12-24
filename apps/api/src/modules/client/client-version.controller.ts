import { Controller, Get } from '@nestjs/common';
@Controller('client')
export class ClientVersionController { @Get('version') getVersion() { return { requiredVersion: process.env.VOXA_CLIENT_REQUIRED_VERSION ?? null, downloadUrl: process.env.VOXA_CLIENT_DOWNLOAD_URL ?? null, blocking: process.env.VOXA_CLIENT_UPDATE_BLOCKING === 'true' }; } }
