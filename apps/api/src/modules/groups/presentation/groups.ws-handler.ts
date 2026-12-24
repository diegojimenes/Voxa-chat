import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  GROUP_MEMBERSHIP_CHECKER_PORT,
  type GroupMembershipCheckerPort,
} from '../../../shared/domain/ports/group-membership-checker.port';
import {
  REALTIME_EMITTER_PORT,
  type RealtimeEmitterPort,
} from '../../../shared/domain/ports/realtime-emitter.port';
import {
  WsHandlerRegistry,
  type WsConnectionContext,
} from '../../../shared/infrastructure/realtime/ws-handler.registry';

@Injectable()
export class GroupsWsHandler implements OnModuleInit {
  constructor(
    @Inject(WsHandlerRegistry)
    private readonly wsRegistry: WsHandlerRegistry,
    @Inject(GROUP_MEMBERSHIP_CHECKER_PORT)
    private readonly membershipChecker: GroupMembershipCheckerPort,
    @Inject(REALTIME_EMITTER_PORT)
    private readonly realtime: RealtimeEmitterPort,
  ) {}

  onModuleInit(): void {
    this.wsRegistry.register({
      name: 'groups',
      onConnect: async (ctx: WsConnectionContext) => {
        const groupIds = await this.membershipChecker.listUserGroupIds(
          ctx.user.userId,
        );
        for (const groupId of groupIds) {
          this.realtime.joinSocketToRoom(ctx.socketId, `group:${groupId}`);
        }
      },
    });
  }
}
