import { PipeTransform } from '@nestjs/common';
import type { ZodType, ZodTypeDef } from 'zod';
import { DomainError } from '../../domain/errors/domain.error';

export class ZodValidationPipe<TOutput> implements PipeTransform<unknown, TOutput> {
  constructor(private readonly schema: ZodType<TOutput, ZodTypeDef, unknown>) {}

  transform(value: unknown): TOutput {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      const firstMessage =
        issues[0]?.message ?? 'Dados de entrada invalidos.';
      throw new DomainError('VALIDATION_ERROR', firstMessage, { issues });
    }
    return result.data;
  }
}
