export type ActiveChatView =
  | { kind: 'channel'; groupId?: string; channelId: string }
  | { kind: 'dm'; conversationId: string }
  | null;

export interface NotificationToast {
  id: string;
  kind: 'channel' | 'dm';
  authorName: string;
  authorAvatarUrl: string | null;
  originLabel: string;
  preview: string;
  targetPath: string;
  groupId?: string;
  channelId?: string;
  conversationId?: string;
  createdAt: string;
}

export interface UnreadCounters {
  byChannel: Record<string, number>;
  byGroup: Record<string, number>;
  byConversation: Record<string, number>;
  totalGroups: number;
  totalDms: number;
  totalAll: number;
}

export function createEmptyUnreadCounters(): UnreadCounters {
  return {
    byChannel: {},
    byGroup: {},
    byConversation: {},
    totalGroups: 0,
    totalDms: 0,
    totalAll: 0,
  };
}

export function recomputeUnreadCounters(
  byChannel: Record<string, number>,
  channelToGroup: ReadonlyMap<string, string>,
  byConversation: Record<string, number>,
): UnreadCounters {
  const cleanChannels: Record<string, number> = {};
  const byGroup: Record<string, number> = {};
  let totalGroups = 0;

  for (const [channelId, count] of Object.entries(byChannel)) {
    if (count > 0) {
      cleanChannels[channelId] = count;
      totalGroups += count;
      const groupId = channelToGroup.get(channelId);
      if (groupId) {
        byGroup[groupId] = (byGroup[groupId] ?? 0) + count;
      }
    }
  }

  const cleanConversations: Record<string, number> = {};
  let totalDms = 0;
  for (const [convId, count] of Object.entries(byConversation)) {
    if (count > 0) {
      cleanConversations[convId] = count;
      totalDms += count;
    }
  }

  return {
    byChannel: cleanChannels,
    byGroup,
    byConversation: cleanConversations,
    totalGroups,
    totalDms,
    totalAll: totalGroups + totalDms,
  };
}

export function formatNotificationPreview(content: string, maxLength = 96): string {
  const normalized = content.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1)}…`;
}
