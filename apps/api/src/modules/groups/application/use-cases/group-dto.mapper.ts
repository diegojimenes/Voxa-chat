import type { ChannelDto, GroupDetailsDto, GroupSummaryDto } from '@voxa/contracts';
import type { VoiceOccupancyReaderPort } from '../../../../shared/domain/ports/voice-occupancy-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { GroupChannelSummary } from '../../domain/entities/group.entity';
import type { GroupWithMemberMeta } from '../../domain/repositories/group.repository';

export function toGroupSummaryDto(
  meta: GroupWithMemberMeta,
  mediaAssets: MediaAssetReaderPort | null = null,
): GroupSummaryDto {
  return {
    id: meta.group.id,
    name: meta.group.name,
    description: meta.group.description,
    inviteCode: meta.group.inviteCode,
    ownerId: meta.group.ownerId,
    avatarUrl: meta.group.avatarMediaKey && mediaAssets
      ? mediaAssets.getPublicUrl(meta.group.avatarMediaKey)
      : null,
    myRole: meta.myRole,
    memberCount: meta.memberCount,
    createdAt: meta.group.createdAt,
  };
}

export function toGroupDetailsDto(
  meta: GroupWithMemberMeta,
  channels: GroupChannelSummary[],
  voiceOccupancy: VoiceOccupancyReaderPort | null,
  mediaAssets: MediaAssetReaderPort | null = null,
): GroupDetailsDto {
  const voiceIds = channels.filter((c) => c.type === 'VOICE').map((c) => c.id);
  const counts =
    voiceOccupancy && voiceIds.length > 0
      ? voiceOccupancy.getCountsByChannelIds(voiceIds)
      : new Map<string, number>();

  const channelDtos: ChannelDto[] = channels.map((c) => ({
    id: c.id,
    groupId: c.groupId,
    name: c.name,
    type: c.type,
    maxParticipants: c.maxParticipants,
    activeVoiceCount: c.type === 'VOICE' ? (counts.get(c.id) ?? 0) : 0,
    createdAt: c.createdAt,
  }));

  return {
    ...toGroupSummaryDto(meta, mediaAssets),
    channels: channelDtos,
  };
}
