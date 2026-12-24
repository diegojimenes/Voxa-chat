import { Global, Module } from '@nestjs/common';
import { CLOCK_PORT, type ClockPort } from '../../shared/domain/ports/clock.port';
import {
  ID_GENERATOR_PORT,
  type IdGeneratorPort,
} from '../../shared/domain/ports/id-generator.port';
import {
  REALTIME_EMITTER_PORT,
  type RealtimeEmitterPort,
} from '../../shared/domain/ports/realtime-emitter.port';
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from '../../shared/domain/ports/unit-of-work.port';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../shared/infrastructure/config/env.config';
import {
  USER_PROFILE_READER_PORT,
  type UserProfileReaderPort,
} from '../auth/domain/ports/user-profile-reader.port';
import { AcceptConnectionUseCase } from './application/use-cases/accept-connection.use-case';
import { DeclineConnectionUseCase } from './application/use-cases/decline-connection.use-case';
import { ListConnectionsUseCase } from './application/use-cases/list-connections.use-case';
import { RemoveConnectionUseCase } from './application/use-cases/remove-connection.use-case';
import { RequestConnectionUseCase } from './application/use-cases/request-connection.use-case';
import { DM_CONNECTION_GATE_PORT } from './domain/ports/dm-connection-gate.port';
import { USER_CONNECTION_READER_PORT } from './domain/ports/user-connection-reader.port';
import {
  USER_CONNECTION_REPOSITORY,
  type UserConnectionRepository,
} from './domain/repositories/user-connection.repository';
import { DmConnectionGateAdapter } from './infrastructure/persistence/dm-connection-gate.adapter';
import { SqliteUserConnectionRepository } from './infrastructure/persistence/sqlite/sqlite-user-connection.repository';
import { UserConnectionReaderAdapter } from './infrastructure/persistence/user-connection-reader.adapter';
import { ConnectionsController } from './presentation/connections.controller';

@Global()
@Module({
  controllers: [ConnectionsController],
  providers: [
    SqliteUserConnectionRepository,
    UserConnectionReaderAdapter,
    DmConnectionGateAdapter,
    {
      provide: USER_CONNECTION_REPOSITORY,
      useExisting: SqliteUserConnectionRepository,
    },
    {
      provide: USER_CONNECTION_READER_PORT,
      useExisting: UserConnectionReaderAdapter,
    },
    {
      provide: DM_CONNECTION_GATE_PORT,
      useExisting: DmConnectionGateAdapter,
    },
    {
      provide: ListConnectionsUseCase,
      inject: [USER_CONNECTION_REPOSITORY, USER_PROFILE_READER_PORT],
      useFactory: (
        connections: UserConnectionRepository,
        userProfiles: UserProfileReaderPort,
      ) => new ListConnectionsUseCase(connections, userProfiles),
    },
    {
      provide: RequestConnectionUseCase,
      inject: [
        USER_CONNECTION_REPOSITORY,
        USER_PROFILE_READER_PORT,
        UNIT_OF_WORK_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
        REALTIME_EMITTER_PORT,
        ENV_CONFIG,
      ],
      useFactory: (
        connections: UserConnectionRepository,
        userProfiles: UserProfileReaderPort,
        uow: UnitOfWorkPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
        realtime: RealtimeEmitterPort,
        env: EnvConfig,
      ) =>
        new RequestConnectionUseCase(
          connections,
          userProfiles,
          uow,
          ids,
          clock,
          realtime,
          env.CONNECTION_DECLINE_COOLDOWN_MS,
        ),
    },
    {
      provide: AcceptConnectionUseCase,
      inject: [
        USER_CONNECTION_REPOSITORY,
        USER_PROFILE_READER_PORT,
        UNIT_OF_WORK_PORT,
        CLOCK_PORT,
        REALTIME_EMITTER_PORT,
      ],
      useFactory: (
        connections: UserConnectionRepository,
        userProfiles: UserProfileReaderPort,
        uow: UnitOfWorkPort,
        clock: ClockPort,
        realtime: RealtimeEmitterPort,
      ) =>
        new AcceptConnectionUseCase(connections, userProfiles, uow, clock, realtime),
    },
    {
      provide: DeclineConnectionUseCase,
      inject: [
        USER_CONNECTION_REPOSITORY,
        USER_PROFILE_READER_PORT,
        UNIT_OF_WORK_PORT,
        CLOCK_PORT,
        REALTIME_EMITTER_PORT,
      ],
      useFactory: (
        connections: UserConnectionRepository,
        userProfiles: UserProfileReaderPort,
        uow: UnitOfWorkPort,
        clock: ClockPort,
        realtime: RealtimeEmitterPort,
      ) =>
        new DeclineConnectionUseCase(connections, userProfiles, uow, clock, realtime),
    },
    {
      provide: RemoveConnectionUseCase,
      inject: [
        USER_CONNECTION_REPOSITORY,
        UNIT_OF_WORK_PORT,
        CLOCK_PORT,
        REALTIME_EMITTER_PORT,
      ],
      useFactory: (
        connections: UserConnectionRepository,
        uow: UnitOfWorkPort,
        clock: ClockPort,
        realtime: RealtimeEmitterPort,
      ) => new RemoveConnectionUseCase(connections, uow, clock, realtime),
    },
  ],
  exports: [USER_CONNECTION_READER_PORT, DM_CONNECTION_GATE_PORT],
})
export class ConnectionsModule {}
