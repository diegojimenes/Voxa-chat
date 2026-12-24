import type { ComponentType } from 'react';
import { FeedPage } from '../../modules/feed/presentation/FeedPage';
import { GroupsPage } from '../../modules/groups/presentation/GroupsPage';
import { DirectMessagesPage } from '../../modules/messaging/presentation/DirectMessagesPage';

/**
 * Extension point owned by Dev FullStack Junior in Wave 2B.
 */
export interface CorePluginRegistry {
  GroupsPage: ComponentType;
  DirectMessagesPage: ComponentType;
  FeedPage: ComponentType;
}

export const corePlugin: CorePluginRegistry = {
  GroupsPage,
  DirectMessagesPage,
  FeedPage,
};
