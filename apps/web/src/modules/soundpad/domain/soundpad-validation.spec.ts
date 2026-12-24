import { SOUNDPAD_MAX_SIZE_BYTES } from '@voxa/contracts';
import { describe, expect, it } from 'vitest';
import {
  deriveDefaultSoundLabel,
  formatSoundpadDuration,
  validateSoundpadDurationMs,
  validateSoundpadFileBasics,
} from './soundpad-validation';

describe('soundpad-validation', () => {
  it('rejeita arquivo vazio', () => {
    const empty = new File([], 'vazio.mp3', { type: 'audio/mpeg' });
    const res = validateSoundpadFileBasics(empty);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/vazio/i);
  });

  it('rejeita formato inválido (MIME ou extensão)', () => {
    const exe = new File([new Uint8Array(100)], 'som.exe', {
      type: 'application/x-msdownload',
    });
    expect(validateSoundpadFileBasics(exe)).toEqual({
      ok: false,
      error: 'Formato inválido. Use MP3, OGG, WAV ou WebM.',
    });

    const txt = new File([new Uint8Array(100)], 'som.txt', { type: '' });
    expect(validateSoundpadFileBasics(txt).ok).toBe(false);
  });

  it('rejeita arquivo maior que 2 MB', () => {
    const big = new File(
      [new Uint8Array(SOUNDPAD_MAX_SIZE_BYTES + 1)],
      'grande.wav',
      { type: 'audio/wav' },
    );
    expect(validateSoundpadFileBasics(big)).toEqual({
      ok: false,
      error: 'O áudio deve ter no máximo 2 MB.',
    });
  });

  it('aceita MP3, OGG, WAV e WebM dentro de 2 MB', () => {
    const files = [
      new File([new Uint8Array(512)], 'a.mp3', { type: 'audio/mpeg' }),
      new File([new Uint8Array(512)], 'b.ogg', { type: 'audio/ogg' }),
      new File([new Uint8Array(512)], 'c.wav', { type: 'audio/wav' }),
      new File([new Uint8Array(512)], 'd.webm', { type: 'audio/webm' }),
    ];
    for (const file of files) {
      expect(validateSoundpadFileBasics(file)).toEqual({ ok: true });
    }
  });

  it('valida duração <= 10s e formata durações em PT-BR', () => {
    expect(validateSoundpadDurationMs(10_000)).toEqual({ ok: true });
    expect(validateSoundpadDurationMs(10_500)).toEqual({
      ok: false,
      error: 'O áudio precisa ter no máximo 10 segundos (este tem 10,5s).',
    });
    expect(validateSoundpadDurationMs(0).ok).toBe(false);

    expect(formatSoundpadDuration(2000)).toBe('2s');
    expect(formatSoundpadDuration(1500)).toBe('1,5s');
    expect(formatSoundpadDuration(800)).toBe('0,8s');
  });

  it('gera nome curto padrão a partir do nome do arquivo', () => {
    expect(deriveDefaultSoundLabel('meu_efeito-legal.wav')).toBe(
      'meu efeito legal',
    );
    expect(
      deriveDefaultSoundLabel('um_nome_muito_grande_que_ultrapassa_32_caracteres.mp3')
        .length,
    ).toBeLessThanOrEqual(32);
  });
});
