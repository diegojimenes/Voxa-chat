import { Global, Module } from '@nestjs/common';
import { CLOCK_PORT, type ClockPort } from '../../shared/domain/ports/clock.port';
import {
  ID_GENERATOR_PORT,
  type IdGeneratorPort,
} from '../../shared/domain/ports/id-generator.port';
import {
  PRESENCE_READER_PORT,
  type PresenceReaderPort,
} from '../../shared/domain/ports/presence-reader.port';
import {
  REALTIME_EMITTER_PORT,
  type RealtimeEmitterPort,
} from '../../shared/domain/ports/realtime-emitter.port';
import { ScryptPasswordHasher } from '../../shared/infrastructure/crypto/scrypt-password-hasher';
import { JwtAuthGuard } from '../../shared/presentation/guards/jwt-auth.guard';
import { FollowUserUseCase } from './application/use-cases/follow-user.use-case';
import { GetCurrentUserUseCase } from './application/use-cases/get-current-user.use-case';
import { LoginUserUseCase } from './application/use-cases/login-user.use-case';
import { LogoutUserUseCase } from './application/use-cases/logout-user.use-case';
import { RegisterUserUseCase } from './application/use-cases/register-user.use-case';
import { SearchUsersUseCase } from './application/use-cases/search-users.use-case';
import { SuggestUsersUseCase } from './application/use-cases/suggest-users.use-case';
import { UnfollowUserUseCase } from './application/use-cases/unfollow-user.use-case';
import { UpdateProfileUseCase } from './application/use-cases/update-profile.use-case';
import {
  PASSWORD_HASHER_PORT,
  type PasswordHasherPort,
} from './domain/ports/password-hasher.port';
import {
  TOKEN_SERVICE_PORT,
  type TokenServicePort,
} from './domain/ports/token-service.port';
import {
  USER_FOLLOW_READER_PORT,
  type UserFollowReaderPort,
} from './domain/ports/user-follow-reader.port';
import { USER_PROFILE_READER_PORT } from './domain/ports/user-profile-reader.port';
import {
  USER_FOLLOW_REPOSITORY,
  type UserFollowRepository,
} from './domain/repositories/user-follow.repository';
import { USER_REPOSITORY, type UserRepository } from './domain/repositories/user.repository';
import { SqliteUserFollowRepository } from './infrastructure/persistence/sqlite/sqlite-user-follow.repository';
import { SqliteUserRepository } from './infrastructure/persistence/sqlite/sqlite-user.repository';
import { UserFollowReaderAdapter } from './infrastructure/persistence/user-follow-reader.adapter';
import { UserProfileReaderAdapter } from './infrastructure/persistence/user-profile-reader.adapter';
import { JwtTokenService } from './infrastructure/security/jwt-token.service';
import { AuthController } from './presentation/auth.controller';
import { UsersController } from './presentation/users.controller';

@Global()
@Module({
  controllers: [AuthController, UsersController],
  providers: [
    {
      provide: USER_REPOSITORY,
      useClass: SqliteUserRepository,
    },
    {
      provide: USER_FOLLOW_REPOSITORY,
      useClass: SqliteUserFollowRepository,
    },
    {
      provide: PASSWORD_HASHER_PORT,
      useClass: ScryptPasswordHasher,
    },
    {
      provide: TOKEN_SERVICE_PORT,
      useClass: JwtTokenService,
    },
    {
      provide: USER_PROFILE_READER_PORT,
      useClass: UserProfileReaderAdapter,
    },
    {
      provide: USER_FOLLOW_READER_PORT,
      useClass: UserFollowReaderAdapter,
    },
    JwtAuthGuard,
    {
      provide: RegisterUserUseCase,
      inject: [
        USER_REPOSITORY,
        PASSWORD_HASHER_PORT,
        TOKEN_SERVICE_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
      ],
      useFactory: (
        users: UserRepository,
        hasher: PasswordHasherPort,
        tokens: TokenServicePort,
        ids: IdGeneratorPort,
        clock: ClockPort,
      ) => new RegisterUserUseCase(users, hasher, tokens, ids, clock),
    },
    {
      provide: LoginUserUseCase,
      inject: [
        USER_REPOSITORY,
        PASSWORD_HASHER_PORT,
        TOKEN_SERVICE_PORT,
        PRESENCE_READER_PORT,
      ],
      useFactory: (
        users: UserRepository,
        hasher: PasswordHasherPort,
        tokens: TokenServicePort,
        presence: PresenceReaderPort,
      ) => new LoginUserUseCase(users, hasher, tokens, presence),
    },
    {
      provide: LogoutUserUseCase,
      inject: [REALTIME_EMITTER_PORT],
      useFactory: (realtime: RealtimeEmitterPort) => new LogoutUserUseCase(realtime),
    },
    {
      provide: GetCurrentUserUseCase,
      inject: [USER_REPOSITORY, PRESENCE_READER_PORT],
      useFactory: (users: UserRepository, presence: PresenceReaderPort) =>
        new GetCurrentUserUseCase(users, presence),
    },
    {
      provide: UpdateProfileUseCase,
      inject: [USER_REPOSITORY, PRESENCE_READER_PORT, CLOCK_PORT],
      useFactory: (
        users: UserRepository,
        presence: PresenceReaderPort,
        clock: ClockPort,
      ) => new UpdateProfileUseCase(users, presence, clock),
    },
    {
      provide: SearchUsersUseCase,
      inject: [USER_REPOSITORY, PRESENCE_READER_PORT, USER_FOLLOW_READER_PORT],
      useFactory: (
        users: UserRepository,
        presence: PresenceReaderPort,
        followReader: UserFollowReaderPort,
      ) => new SearchUsersUseCase(users, presence, followReader),
    },
    {
      provide: SuggestUsersUseCase,
      inject: [USER_FOLLOW_REPOSITORY, PRESENCE_READER_PORT],
      useFactory: (follows: UserFollowRepository, presence: PresenceReaderPort) =>
        new SuggestUsersUseCase(follows, presence),
    },
    {
      provide: FollowUserUseCase,
      inject: [USER_REPOSITORY, USER_FOLLOW_REPOSITORY, CLOCK_PORT],
      useFactory: (
        users: UserRepository,
        follows: UserFollowRepository,
        clock: ClockPort,
      ) => new FollowUserUseCase(users, follows, clock),
    },
    {
      provide: UnfollowUserUseCase,
      inject: [USER_REPOSITORY, USER_FOLLOW_REPOSITORY],
      useFactory: (users: UserRepository, follows: UserFollowRepository) =>
        new UnfollowUserUseCase(users, follows),
    },
  ],
  exports: [
    TOKEN_SERVICE_PORT,
    USER_PROFILE_READER_PORT,
    USER_FOLLOW_READER_PORT,
    JwtAuthGuard,
  ],
})
export class AuthModule {}
