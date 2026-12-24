import type { IceServersResponseDto } from '@voxa/contracts';
import type { IceConfigPort } from '../../domain/ports/ice-config.port';

export class GetIceServersUseCase {
  constructor(private readonly iceConfig: IceConfigPort) {}

  execute(): IceServersResponseDto {
    return {
      iceServers: this.iceConfig.getIceServers(),
    };
  }
}
