import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  createGroupRequestSchema,
  updateGroupRequestSchema,
  updateMemberRestrictionRequestSchema,
  joinGroupRequestSchema,
  type CreateGroupRequestDto,
  type GroupDetailsResponseDto,
  type GroupListResponseDto,
  type GroupMembersResponseDto,
  type JoinGroupRequestDto,
  type UpdateGroupRequestDto,
  type UpdateMemberRestrictionRequestDto,
  type RegenerateInviteResponseDto,
} from '@voxa/contracts';
import { z } from 'zod';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { CreateGroupUseCase } from '../application/use-cases/create-group.use-case';
import { GetGroupDetailsUseCase } from '../application/use-cases/get-group-details.use-case';
import { JoinGroupByCodeUseCase } from '../application/use-cases/join-group-by-code.use-case';
import { LeaveGroupUseCase } from '../application/use-cases/leave-group.use-case';
import { ListGroupMembersUseCase } from '../application/use-cases/list-group-members.use-case';
import { ListUserGroupsUseCase } from '../application/use-cases/list-user-groups.use-case';
import { RegenerateInviteCodeUseCase } from '../application/use-cases/regenerate-invite-code.use-case';
import { UpdateGroupSettingsUseCase } from '../application/use-cases/update-group-settings.use-case';
import { RemoveGroupMemberUseCase } from '../application/use-cases/remove-group-member.use-case';
import { UpdateMemberRestrictionUseCase } from '../application/use-cases/update-member-restriction.use-case';

const groupIdParamSchema = z.string().uuid('ID do grupo invalido.');

@Controller('groups')
@UseGuards(JwtAuthGuard)
export class GroupsController {
  constructor(
    @Inject(CreateGroupUseCase)
    private readonly createGroup: CreateGroupUseCase,
    @Inject(ListUserGroupsUseCase)
    private readonly listUserGroups: ListUserGroupsUseCase,
    @Inject(GetGroupDetailsUseCase)
    private readonly getGroupDetails: GetGroupDetailsUseCase,
    @Inject(JoinGroupByCodeUseCase)
    private readonly joinGroupByCode: JoinGroupByCodeUseCase,
    @Inject(ListGroupMembersUseCase)
    private readonly listGroupMembers: ListGroupMembersUseCase,
    @Inject(LeaveGroupUseCase)
    private readonly leaveGroup: LeaveGroupUseCase,
    @Inject(RegenerateInviteCodeUseCase)
    private readonly regenerateInvite: RegenerateInviteCodeUseCase,
    @Inject(UpdateGroupSettingsUseCase)
    private readonly updateSettings: UpdateGroupSettingsUseCase,
    @Inject(RemoveGroupMemberUseCase)
    private readonly removeMember: RemoveGroupMemberUseCase,
    @Inject(UpdateMemberRestrictionUseCase)
    private readonly updateRestriction: UpdateMemberRestrictionUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createGroupRequestSchema))
    body: CreateGroupRequestDto,
  ): Promise<GroupDetailsResponseDto> {
    return this.createGroup.execute(user.userId, body);
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GroupListResponseDto> {
    return this.listUserGroups.execute(user.userId);
  }

  @Post('join')
  @HttpCode(HttpStatus.OK)
  async join(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(joinGroupRequestSchema))
    body: JoinGroupRequestDto,
  ): Promise<GroupDetailsResponseDto> {
    return this.joinGroupByCode.execute(user.userId, body);
  }

  @Get(':groupId')
  async details(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ZodValidationPipe(groupIdParamSchema)) groupId: string,
  ): Promise<GroupDetailsResponseDto> {
    return this.getGroupDetails.execute(user.userId, groupId);
  }

  @Get(':groupId/members')
  async members(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ZodValidationPipe(groupIdParamSchema)) groupId: string,
  ): Promise<GroupMembersResponseDto> {
    return this.listGroupMembers.execute(user.userId, groupId);
  }

  @Delete(':groupId/leave')
  @HttpCode(HttpStatus.NO_CONTENT)
  async leave(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ZodValidationPipe(groupIdParamSchema)) groupId: string,
  ): Promise<void> {
    await this.leaveGroup.execute(user.userId, groupId);
  }

  @Post(':groupId/invite/regenerate')
  @HttpCode(HttpStatus.OK)
  async regenerateInviteCode(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ZodValidationPipe(groupIdParamSchema)) groupId: string,
  ): Promise<RegenerateInviteResponseDto> {
    return this.regenerateInvite.execute(user.userId, groupId);
  }

  @Patch(':groupId')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ZodValidationPipe(groupIdParamSchema)) groupId: string,
    @Body(new ZodValidationPipe(updateGroupRequestSchema)) body: UpdateGroupRequestDto,
  ): Promise<GroupDetailsResponseDto> {
    return this.updateSettings.execute(user.userId, groupId, body);
  }

  @Delete(':groupId/members/:memberId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ZodValidationPipe(groupIdParamSchema)) groupId: string,
    @Param('memberId', new ZodValidationPipe(groupIdParamSchema)) memberId: string,
  ): Promise<void> {
    await this.removeMember.execute(user.userId, groupId, memberId);
  }

  @Patch(':groupId/members/:memberId/restriction')
  @HttpCode(HttpStatus.NO_CONTENT)
  async restriction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ZodValidationPipe(groupIdParamSchema)) groupId: string,
    @Param('memberId', new ZodValidationPipe(groupIdParamSchema)) memberId: string,
    @Body(new ZodValidationPipe(updateMemberRestrictionRequestSchema)) body: UpdateMemberRestrictionRequestDto,
  ): Promise<void> {
    await this.updateRestriction.execute(user.userId, groupId, memberId, body);
  }
}
