import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { InviteCodeGeneratorPort } from '../../domain/ports/invite-code-generator.port';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

@Injectable()
export class CryptoInviteCodeGenerator implements InviteCodeGeneratorPort {
  generate(): string {
    let code = '';
    for (let i = 0; i < 8; i += 1) {
      code += ALPHABET[randomInt(0, ALPHABET.length)]!;
    }
    return code;
  }
}
