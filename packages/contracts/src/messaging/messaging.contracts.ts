import { z } from 'zod';
import { publicUserDtoSchema } from '../auth/auth.contracts.js';
import {
  connectionSourceSchema,
  connectionStatusSchema,
} from '../connections/connection-status.js';

export const MESSAGE_MAX_LENGTH = 2000;

export const MESSAGE_ATTACHMENT_TYPES = ['IMAGE', 'GIF', 'STICKER'] as const;
export const messageAttachmentTypeSchema = z.enum(MESSAGE_ATTACHMENT_TYPES);
export type MessageAttachmentType = z.infer<typeof messageAttachmentTypeSchema>;

export const messageAttachmentInputSchema = z
  .discriminatedUnion('type', [
    z.object({
      type: z.literal('IMAGE'),
      mediaKey: z.string().min(1),
      label: z.string().trim().max(120).optional(),
      width: z.number().int().positive().max(8192).optional(),
      height: z.number().int().positive().max(8192).optional(),
    }),
    z.object({
      type: z.literal('GIF'),
      mediaKey: z.string().min(1).optional(),
      url: z.string().min(1).max(1000).optional(),
      label: z.string().trim().max(120).optional(),
      width: z.number().int().positive().max(4096).optional(),
      height: z.number().int().positive().max(4096).optional(),
    }),
    z.object({
      type: z.literal('STICKER'),
      stickerId: z.string().uuid('Figurinha invalida.'),
    }),
  ])
  .superRefine((v, ctx) => {
    if (v.type === 'GIF' && !v.mediaKey && !v.url) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Informe mediaKey ou url para enviar um GIF.',
        path: ['url'],
      });
    }
  });
export type MessageAttachmentInputDto = z.infer<typeof messageAttachmentInputSchema>;

export const messageAttachmentDtoSchema = z.object({
  type: messageAttachmentTypeSchema,
  url: z.string().min(1),
  mediaKey: z.string().nullable(),
  stickerId: z.string().uuid().nullable(),
  label: z.string().nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});
export type MessageAttachmentDto = z.infer<typeof messageAttachmentDtoSchema>;

export const messageContentSchema = z
  .string()
  .trim()
  .min(1, 'A mensagem nao pode estar vazia.')
  .max(MESSAGE_MAX_LENGTH, `A mensagem deve ter no maximo ${MESSAGE_MAX_LENGTH} caracteres.`);

const optionalMessageContentSchema = z
  .string()
  .trim()
  .max(MESSAGE_MAX_LENGTH, `A mensagem deve ter no maximo ${MESSAGE_MAX_LENGTH} caracteres.`)
  .optional()
  .default('');

function validateMessageContentAndAttachment(
  data: { content: string; attachment?: MessageAttachmentInputDto | null },
  ctx: z.RefinementCtx,
): void {
  const hasContent = data.content.length > 0;
  const hasAttachment = Boolean(data.attachment);

  if (!hasContent && !hasAttachment) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'A mensagem nao pode estar vazia.',
      path: ['content'],
    });
    return;
  }

  if (data.attachment?.type === 'STICKER' && hasContent) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Figurinhas devem ser enviadas sem legenda de texto.',
      path: ['content'],
    });
  }
}

export const sendChannelMessageRequestSchema = z
  .object({
    content: optionalMessageContentSchema,
    attachment: messageAttachmentInputSchema.nullable().optional(),
  })
  .superRefine(validateMessageContentAndAttachment);
export type SendChannelMessageRequestDto = z.infer<typeof sendChannelMessageRequestSchema>;

export const openDirectConversationRequestSchema = z.object({
  targetUserId: z.string().uuid('Usuario de destino invalido.'),
});
export type OpenDirectConversationRequestDto = z.infer<
  typeof openDirectConversationRequestSchema
>;

export const sendDirectMessageRequestSchema = z
  .object({
    content: optionalMessageContentSchema,
    attachment: messageAttachmentInputSchema.nullable().optional(),
  })
  .superRefine(validateMessageContentAndAttachment);
export type SendDirectMessageRequestDto = z.infer<typeof sendDirectMessageRequestSchema>;

export const editMessageRequestSchema = z.object({
  content: optionalMessageContentSchema,
});
export type EditMessageRequestDto = z.infer<typeof editMessageRequestSchema>;

export const channelMessageDtoSchema = z.object({
  id: z.string().uuid(),
  channelId: z.string().uuid(),
  author: publicUserDtoSchema,
  content: z.string(),
  attachment: messageAttachmentDtoSchema.nullable(),
  createdAt: z.string(),
  editedAt: z.string().nullable().optional(),
  reactions: z.array(z.object({
    emoji: z.string().min(1),
    count: z.number().int().min(1),
    reactedByMe: z.boolean(),
  })).optional(),
});
export type ChannelMessageDto = z.infer<typeof channelMessageDtoSchema>;

export const channelMessageResponseSchema = z.object({
  message: channelMessageDtoSchema,
});
export type ChannelMessageResponseDto = z.infer<typeof channelMessageResponseSchema>;

export const directMessageDtoSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().uuid(),
  sender: publicUserDtoSchema,
  content: z.string(),
  attachment: messageAttachmentDtoSchema.nullable(),
  createdAt: z.string(),
  editedAt: z.string().nullable().optional(),
  reactions: z.array(z.object({
    emoji: z.string().min(1),
    count: z.number().int().min(1),
    reactedByMe: z.boolean(),
  })).optional(),
});
export type DirectMessageDto = z.infer<typeof directMessageDtoSchema>;

export const messageReactionRequestSchema = z.object({
  emoji: z.string().trim().min(1, 'Informe uma reacao.').max(32, 'Reacao invalida.'),
});
export type MessageReactionRequestDto = z.infer<typeof messageReactionRequestSchema>;

export const messageReactionSummarySchema = z.object({
  emoji: z.string().min(1),
  count: z.number().int().min(1),
  reactedByMe: z.boolean(),
});
export type MessageReactionSummaryDto = z.infer<typeof messageReactionSummarySchema>;

export const messageReactionsResponseSchema = z.object({
  messageId: z.string().uuid(),
  reactions: z.array(messageReactionSummarySchema),
});
export type MessageReactionsResponseDto = z.infer<typeof messageReactionsResponseSchema>;

export const directMessageResponseSchema = z.object({
  message: directMessageDtoSchema,
});
export type DirectMessageResponseDto = z.infer<typeof directMessageResponseSchema>;

export const directConversationLastMessageSchema = z.object({
  id: z.string().uuid(),
  senderId: z.string().uuid(),
  content: z.string(),
  attachmentType: messageAttachmentTypeSchema.nullable(),
  previewText: z.string(),
  createdAt: z.string(),
  editedAt: z.string().nullable().optional(),
});

export const dmBlockReasonSchema = z.enum([
  'PENDING_ACCEPTANCE',
  'NEED_ACCEPTANCE_TO_REPLY',
  'DECLINED',
]);
export type DmBlockReason = z.infer<typeof dmBlockReasonSchema>;

export const directConversationDtoSchema = z.object({
  id: z.string().uuid(),
  peer: publicUserDtoSchema,
  lastMessage: directConversationLastMessageSchema.nullable(),
  lastMessageAt: z.string(),
  createdAt: z.string(),
  connectionStatus: connectionStatusSchema.optional(),
  connectionId: z.string().uuid().nullable().optional(),
  connectionSource: connectionSourceSchema.nullable().optional(),
  canSendMessage: z.boolean().optional(),
  dmBlockReason: dmBlockReasonSchema.nullable().optional(),
});
export type DirectConversationDto = z.infer<typeof directConversationDtoSchema>;

export const directConversationResponseSchema = z.object({
  conversation: directConversationDtoSchema,
});
export type DirectConversationResponseDto = z.infer<
  typeof directConversationResponseSchema
>;

export const directConversationListResponseSchema = z.object({
  items: z.array(directConversationDtoSchema),
});
export type DirectConversationListResponseDto = z.infer<
  typeof directConversationListResponseSchema
>;

// WebSocket payloads & events
export const channelSubscribePayloadSchema = z.object({
  channelId: z.string().uuid(),
});
export type ChannelSubscribePayload = z.infer<typeof channelSubscribePayloadSchema>;

export const channelUnsubscribePayloadSchema = z.object({
  channelId: z.string().uuid(),
});
export type ChannelUnsubscribePayload = z.infer<typeof channelUnsubscribePayloadSchema>;

export const wsSendChannelMessagePayloadSchema = z
  .object({
    channelId: z.string().uuid(),
    content: optionalMessageContentSchema,
    attachment: messageAttachmentInputSchema.nullable().optional(),
    clientTempId: z.string().max(100).optional(),
  })
  .superRefine(validateMessageContentAndAttachment);
export type WsSendChannelMessagePayload = z.infer<
  typeof wsSendChannelMessagePayloadSchema
>;

export const wsChannelMessageNewEventSchema = z.object({
  message: channelMessageDtoSchema,
  clientTempId: z.string().optional(),
});
export type WsChannelMessageNewEvent = z.infer<typeof wsChannelMessageNewEventSchema>;

export const wsChannelMessageNotifyEventSchema = z.object({
  groupId: z.string().uuid(),
  channelId: z.string().uuid(),
  channelName: z.string(),
  previewText: z.string(),
  message: channelMessageDtoSchema,
});
export type WsChannelMessageNotifyEvent = z.infer<
  typeof wsChannelMessageNotifyEventSchema
>;

export const wsSendDirectMessagePayloadSchema = z
  .object({
    conversationId: z.string().uuid(),
    content: optionalMessageContentSchema,
    attachment: messageAttachmentInputSchema.nullable().optional(),
    clientTempId: z.string().max(100).optional(),
  })
  .superRefine(validateMessageContentAndAttachment);
export type WsSendDirectMessagePayload = z.infer<
  typeof wsSendDirectMessagePayloadSchema
>;

export const wsDirectMessageNewEventSchema = z.object({
  message: directMessageDtoSchema,
  clientTempId: z.string().optional(),
});
export type WsDirectMessageNewEvent = z.infer<typeof wsDirectMessageNewEventSchema>;

export const wsEditChannelMessagePayloadSchema = z.object({
  channelId: z.string().uuid(),
  messageId: z.string().uuid(),
  content: optionalMessageContentSchema,
  clientTempId: z.string().max(100).optional(),
});
export type WsEditChannelMessagePayload = z.infer<
  typeof wsEditChannelMessagePayloadSchema
>;

export const wsChannelMessageUpdatedEventSchema = z.object({
  message: channelMessageDtoSchema,
  clientTempId: z.string().optional(),
});
export type WsChannelMessageUpdatedEvent = z.infer<
  typeof wsChannelMessageUpdatedEventSchema
>;

export const wsEditDirectMessagePayloadSchema = z.object({
  conversationId: z.string().uuid(),
  messageId: z.string().uuid(),
  content: optionalMessageContentSchema,
  clientTempId: z.string().max(100).optional(),
});
export type WsEditDirectMessagePayload = z.infer<
  typeof wsEditDirectMessagePayloadSchema
>;

export const wsDirectMessageUpdatedEventSchema = z.object({
  message: directMessageDtoSchema,
  clientTempId: z.string().optional(),
});
export type WsDirectMessageUpdatedEvent = z.infer<
  typeof wsDirectMessageUpdatedEventSchema
>;

export const MESSAGING_WS_EVENTS = {
  CHANNEL_SUBSCRIBE: 'channel:subscribe',
  CHANNEL_UNSUBSCRIBE: 'channel:unsubscribe',
  CHANNEL_MESSAGE_SEND: 'channel:message:send',
  CHANNEL_MESSAGE_NEW: 'channel:message:new',
  CHANNEL_MESSAGE_NOTIFICATION: 'channel:message:notify',
  CHANNEL_MESSAGE_EDIT: 'channel:message:edit',
  CHANNEL_MESSAGE_UPDATED: 'channel:message:updated',
  DM_MESSAGE_SEND: 'dm:message:send',
  DM_MESSAGE_NEW: 'dm:message:new',
  DM_MESSAGE_EDIT: 'dm:message:edit',
  DM_MESSAGE_UPDATED: 'dm:message:updated',
} as const;

export function formatChatMessagePreview(
  content: string,
  attachment?: { type: MessageAttachmentType; label?: string | null } | null,
  maxLength = 90,
): string {
  const clean = content.replace(/\s+/g, ' ').trim();
  const baseLabel =
    attachment?.type === 'IMAGE'
      ? 'Imagem'
      : attachment?.type === 'GIF'
        ? 'GIF'
        : attachment?.type === 'STICKER'
          ? 'Figurinha'
          : '';

  let preview = clean;
  if (!clean && baseLabel) {
    preview = baseLabel;
  } else if (clean && baseLabel && attachment?.type !== 'STICKER') {
    preview = `${baseLabel}: ${clean}`;
  }

  if (preview.length <= maxLength) {
    return preview;
  }
  return `${preview.slice(0, maxLength - 1).trimEnd()}…`;
}
