import { Global, Module } from '@nestjs/common';
import { CLOCK_PORT } from '../../domain/ports/clock.port';
import { DATABASE_HEALTH_PORT } from '../../domain/ports/database-health.port';
import { ID_GENERATOR_PORT } from '../../domain/ports/id-generator.port';
import { UNIT_OF_WORK_PORT } from '../../domain/ports/unit-of-work.port';
import { ENV_CONFIG, loadEnvConfig } from '../config/env.config';
import { SystemClock } from '../system/system-clock';
import { UuidIdGenerator } from '../system/uuid-id-generator';
import { MigrationRunner } from './sqlite/migration.runner';
import { SqliteClient } from './sqlite/sqlite.client';
import { SqliteUnitOfWork } from './sqlite/sqlite-unit-of-work';

@Global()
@Module({
  providers: [
    {
      provide: ENV_CONFIG,
      useFactory: () => loadEnvConfig(),
    },
    SqliteClient,
    {
      provide: DATABASE_HEALTH_PORT,
      useExisting: SqliteClient,
    },
    MigrationRunner,
    {
      provide: UNIT_OF_WORK_PORT,
      useClass: SqliteUnitOfWork,
    },
    {
      provide: CLOCK_PORT,
      useClass: SystemClock,
    },
    {
      provide: ID_GENERATOR_PORT,
      useClass: UuidIdGenerator,
    },
  ],
  exports: [
    ENV_CONFIG,
    SqliteClient,
    DATABASE_HEALTH_PORT,
    MigrationRunner,
    UNIT_OF_WORK_PORT,
    CLOCK_PORT,
    ID_GENERATOR_PORT,
  ],
})
export class DatabaseModule {}
