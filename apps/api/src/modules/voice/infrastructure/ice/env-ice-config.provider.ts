import { Inject, Injectable } from '@nestjs/common';
import type { IceServerDto } from '@voxa/contracts';
import { ENV_CONFIG, type EnvConfig } from '../../../../shared/infrastructure/config/env.config';
import type { IceConfigPort } from '../../domain/ports/ice-config.port';

function parseUrls(raw: string): string[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

@Injectable()
export class EnvIceConfigProvider implements IceConfigPort {
  private readonly servers: IceServerDto[];

  constructor(@Inject(ENV_CONFIG) env: EnvConfig) {
    const servers: IceServerDto[] = [];
    const stunUrls = parseUrls(env.WEBRTC_STUN_URLS);
    if (stunUrls.length > 0) {
      servers.push({ urls: stunUrls });
    }

    const turnUrls = parseUrls(env.WEBRTC_TURN_URLS);
    if (turnUrls.length > 0) {
      const turnServer: IceServerDto = { urls: turnUrls };
      if (env.WEBRTC_TURN_USERNAME) {
        turnServer.username = env.WEBRTC_TURN_USERNAME;
      }
      if (env.WEBRTC_TURN_CREDENTIAL) {
        turnServer.credential = env.WEBRTC_TURN_CREDENTIAL;
      }
      servers.push(turnServer);
    }

    this.servers = servers;
  }

  getIceServers(): IceServerDto[] {
    return this.servers.map((server) => ({
      ...server,
      urls: Array.isArray(server.urls) ? [...server.urls] : server.urls,
    }));
  }
}
