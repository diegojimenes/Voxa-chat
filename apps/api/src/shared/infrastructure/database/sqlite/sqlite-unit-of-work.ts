import { Inject, Injectable } from '@nestjs/common';
import type { UnitOfWorkPort } from '../../../domain/ports/unit-of-work.port';
import { SqliteClient } from './sqlite.client';

@Injectable()
export class SqliteUnitOfWork implements UnitOfWorkPort {
  private txDepth = 0;

  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async runInTransaction<T>(work: () => Promise<T> | T): Promise<T> {
    const isTopLevel = this.txDepth === 0;
    const savepointName = `sp_${this.txDepth}`;

    if (isTopLevel) {
      this.sqlite.exec('BEGIN IMMEDIATE');
    } else {
      this.sqlite.exec(`SAVEPOINT ${savepointName}`);
    }

    this.txDepth += 1;
    try {
      const result = await work();
      this.txDepth -= 1;
      if (isTopLevel) {
        this.sqlite.exec('COMMIT');
      } else {
        this.sqlite.exec(`RELEASE SAVEPOINT ${savepointName}`);
      }
      return result;
    } catch (error) {
      this.txDepth -= 1;
      if (isTopLevel) {
        this.sqlite.exec('ROLLBACK');
      } else {
        this.sqlite.exec(`ROLLBACK TO SAVEPOINT ${savepointName}`);
        this.sqlite.exec(`RELEASE SAVEPOINT ${savepointName}`);
      }
      throw error;
    }
  }
}
