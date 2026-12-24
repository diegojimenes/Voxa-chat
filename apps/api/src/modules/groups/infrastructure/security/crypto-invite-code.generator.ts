import crypto from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { InviteCodeGeneratorPort } from '../../domain/ports/invite-code-generator.port';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

@Injectable()
export class CryptoInviteCodeGenerator implements InviteCodeGeneratorPort {
  generate(): string {
    const bytes = crypto.randomBytes(8);
    let code = '';
    for (let i = 0; i < 8; i += 1) {
      code += ALPHABET[bytes[i]! % ALPHABET.length]!;
    }
    return code;
  }
}
