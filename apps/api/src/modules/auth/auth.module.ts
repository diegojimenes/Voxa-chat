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
import {
  USER_CONNECTION_READER_PORT,
  type UserConnectionReaderPort,
} from '../connections/domain/ports/user-connection-reader.port';
import { FollowUserUseCase } from './application/use-cases/follow-user.use-case';
import { GetCurrentUserUseCase } from './application/use-cases/get-current-user.use-case';
import {
  DIRECT_CONVERSATION_LOOKUP_PORT,
  GetPublicProfileUseCase,
  type DirectConversationLookupPort,
} from './application/use-cases/get-public-profile.use-case';
import { LoginUserUseCase } from './application/use-cases/login-user.use-case';
import { LogoutUserUseCase } from './application/use-cases/logout-user.use-case';
import { RegisterUserUseCase } from './application/use-cases/register-user.use-case';
import { CreateInvitationsUseCase } from './application/use-cases/create-invitations.use-case';
import { ManagePersonalInvitationsUseCase } from './application/use-cases/manage-personal-invitations.use-case';
import { INVITATION_CODE_REPOSITORY, type InvitationCodeRepository } from './domain/repositories/invitation-code.repository';
import { SqliteInvitationCodeRepository } from './infrastructure/persistence/sqlite/sqlite-invitation-code.repository';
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
      provide: INVITATION_CODE_REPOSITORY,
      useClass: SqliteInvitationCodeRepository,
    },
    {
      provide: CreateInvitationsUseCase,
      inject: [INVITATION_CODE_REPOSITORY, CLOCK_PORT],
      useFactory: (invitations: InvitationCodeRepository, clock: ClockPort) =>
        new CreateInvitationsUseCase(invitations, clock),
    },
    {
      provide: ManagePersonalInvitationsUseCase,
      inject: [INVITATION_CODE_REPOSITORY, CLOCK_PORT],
      useFactory: (invitations: InvitationCodeRepository, clock: ClockPort) =>
        new ManagePersonalInvitationsUseCase(invitations, clock),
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
        INVITATION_CODE_REPOSITORY,
      ],
      useFactory: (
        users: UserRepository,
        hasher: PasswordHasherPort,
        tokens: TokenServicePort,
        ids: IdGeneratorPort,
        clock: ClockPort,
        invitations: InvitationCodeRepository,
      ) => new RegisterUserUseCase(users, hasher, tokens, ids, clock, invitations),
    },
    {
      provide: LoginUserUseCase,
      inject: [
        USER_REPOSITORY,
        PASSWORD_HASHER_PORT,
        TOKEN_SERVICE_PORT,
        PRESENCE_READER_PORT,
        USER_FOLLOW_REPOSITORY,
        { token: USER_CONNECTION_READER_PORT, optional: true },
      ],
      useFactory: (
        users: UserRepository,
        hasher: PasswordHasherPort,
        tokens: TokenServicePort,
        presence: PresenceReaderPort,
        follows: UserFollowRepository,
        connections?: UserConnectionReaderPort,
      ) =>
        new LoginUserUseCase(
          users,
          hasher,
          tokens,
          presence,
          follows,
          connections,
        ),
    },
    {
      provide: LogoutUserUseCase,
      inject: [REALTIME_EMITTER_PORT, TOKEN_SERVICE_PORT],
      useFactory: (realtime: RealtimeEmitterPort, tokens: TokenServicePort) =>
        new LogoutUserUseCase(realtime, tokens),
    },
    {
      provide: GetCurrentUserUseCase,
      inject: [
        USER_REPOSITORY,
        PRESENCE_READER_PORT,
        USER_FOLLOW_REPOSITORY,
        { token: USER_CONNECTION_READER_PORT, optional: true },
      ],
      useFactory: (
        users: UserRepository,
        presence: PresenceReaderPort,
        follows: UserFollowRepository,
        connections?: UserConnectionReaderPort,
      ) => new GetCurrentUserUseCase(users, presence, follows, connections),
    },
    {
      provide: UpdateProfileUseCase,
      inject: [
        USER_REPOSITORY,
        PRESENCE_READER_PORT,
        CLOCK_PORT,
        USER_FOLLOW_REPOSITORY,
        { token: USER_CONNECTION_READER_PORT, optional: true },
      ],
      useFactory: (
        users: UserRepository,
        presence: PresenceReaderPort,
        clock: ClockPort,
        follows: UserFollowRepository,
        connections?: UserConnectionReaderPort,
      ) => new UpdateProfileUseCase(users, presence, clock, follows, connections),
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
    {
      provide: GetPublicProfileUseCase,
      inject: [
        USER_REPOSITORY,
        USER_FOLLOW_REPOSITORY,
        PRESENCE_READER_PORT,
        { token: USER_CONNECTION_READER_PORT, optional: true },
        { token: DIRECT_CONVERSATION_LOOKUP_PORT, optional: true },
      ],
      useFactory: (
        users: UserRepository,
        follows: UserFollowRepository,
        presence: PresenceReaderPort,
        connections?: UserConnectionReaderPort,
        dmLookup?: DirectConversationLookupPort,
      ) =>
        new GetPublicProfileUseCase(users, follows, presence, connections, dmLookup),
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
