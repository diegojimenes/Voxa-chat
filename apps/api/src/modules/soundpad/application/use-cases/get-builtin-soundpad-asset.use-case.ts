import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type {
  BuiltinSoundpadAssetInfo,
  BuiltinSoundpadAssetsPort,
} from '../../domain/ports/builtin-soundpad-assets.port';

export class GetBuiltinSoundpadAssetUseCase {
  constructor(private readonly assets: BuiltinSoundpadAssetsPort) {}

  async stat(filename: string): Promise<BuiltinSoundpadAssetInfo> {
    const info = await this.assets.stat(filename);
    if (!info) {
      throw new DomainError('SOUNDPAD_SOUND_NOT_FOUND', 'Som oficial não encontrado.');
    }
    return info;
  }

  async openStream(
    filename: string,
    range: { start: number; end: number },
  ): Promise<unknown> {
    const opened = await this.assets.openReadStream(filename, range);
    if (!opened) {
      throw new DomainError('SOUNDPAD_SOUND_NOT_FOUND', 'Som oficial não encontrado.');
    }
    return opened.stream;
  }
}
