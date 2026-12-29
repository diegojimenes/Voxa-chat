import { DomainError } from '../../../../shared/domain/errors/domain.error';

export const MUSIC_ERROR_MESSAGES = {
  MUSIC_PROVIDER_UNAVAILABLE:
    'O serviço de música está indisponível no momento. Tente novamente em instantes.',
  MUSIC_LIVESTREAM_UNSUPPORTED:
    'Transmissões ao vivo não são suportadas no momento.',
  MUSIC_TRACK_NOT_AVAILABLE: 'Este vídeo não está disponível.',
  MUSIC_AUDIO_TOO_LARGE: 'Este áudio é grande demais para tocar na sala.',
  MUSIC_TRACK_TOO_LONG: 'Este vídeo é muito longo para tocar na sala.',
  MUSIC_INVALID_URL: 'Esse link do YouTube não é válido.',
  MUSIC_QUEUE_FULL: 'A fila está cheia (máximo de 30 músicas).',
  MUSIC_ALREADY_IN_QUEUE: 'Esta música já está na fila da sala.',
  MUSIC_NOT_PLAYING: 'Nenhuma música está tocando agora.',
  MUSIC_AUDIO_NOT_READY: 'O áudio ainda está sendo preparado.',
  MUSIC_TRACK_NOT_FOUND: 'Esta música não está mais disponível.',
  MUSIC_TRACK_NOT_IN_QUEUE: 'Esta música não está na fila.',
  MUSIC_STREAM_TOKEN_INVALID: 'Link de áudio inválido ou expirado.',
  MUSIC_RANGE_NOT_SATISFIABLE: 'Intervalo de áudio inválido.',
  MUSIC_INVALID_SEEK: 'Posição de busca inválida.',
  FORBIDDEN: 'Você precisa estar na sala de voz para usar o Zunir Música.',
} as const;

export class MusicLoadCancelledError extends Error {
  constructor() {
    super('Music load cancelled');
    this.name = 'MusicLoadCancelledError';
  }
}

export interface YtDlpFailureInput {
  spawnError?: Error;
  exitCode: number | null;
  stderr: string;
  stdout?: string;
  aborted: boolean;
  timedOut: boolean;
  overflow?: boolean;
}

export type YtDlpErrorCategory =
  | 'cancelled'
  | 'unavailable'
  | 'blocked'
  | 'live'
  | 'not_available'
  | 'too_large';

export function classifyYtDlpFailure(input: YtDlpFailureInput): DomainError {
  const category = classifyYtDlpCategory(input);
  if (category === 'cancelled') {
    return new DomainError(
      'MUSIC_PROVIDER_UNAVAILABLE',
      MUSIC_ERROR_MESSAGES.MUSIC_PROVIDER_UNAVAILABLE,
      { category },
    );
  }
  const code =
    category === 'live'
      ? 'MUSIC_LIVESTREAM_UNSUPPORTED'
      : category === 'not_available'
        ? 'MUSIC_TRACK_NOT_AVAILABLE'
        : category === 'too_large'
          ? 'MUSIC_AUDIO_TOO_LARGE'
          : 'MUSIC_PROVIDER_UNAVAILABLE';
  return new DomainError(code, MUSIC_ERROR_MESSAGES[code], { category });
}

export function classifyYtDlpCategory(input: YtDlpFailureInput): YtDlpErrorCategory {
  if (input.aborted) {
    return 'cancelled';
  }
  if (input.timedOut || input.overflow || input.spawnError) {
    return 'unavailable';
  }

  const text = `${input.stderr}\n${input.stdout ?? ''}`.toLowerCase();

  if (
    /sign in to confirm you're not a bot|captcha|checkpoint|bot check|http error 429|http error 403|confirm you are not a bot/.test(
      text,
    )
  ) {
    return 'blocked';
  }
  if (/live event will begin|is live|premieres|upcoming|livestream/.test(text)) {
    return 'live';
  }
  if (/file is larger than max-filesize|exceeds maximum file size/.test(text)) {
    return 'too_large';
  }
  if (
    /private video|video unavailable|members-only|age-restricted|not available in your country|has been removed|removed by|join this channel to get access/.test(
      text,
    )
  ) {
    return 'not_available';
  }
  return 'unavailable';
}
