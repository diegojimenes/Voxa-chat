import { useCallback, useRef, useState, type DragEvent } from 'react';
import type { MessageAttachmentInputDto } from '../../domain/messaging.types';
import type { ChatMediaApi } from '../../infrastructure/chat-media.api';
import type {
  IncomingChatFileDrop,
  PendingChatFile,
} from './ChatComposer';

function hasDraggedFiles(event: DragEvent<HTMLElement>): boolean {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes('Files');
}

export function useChatDropzone() {
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [incomingDropFile, setIncomingDropFile] =
    useState<IncomingChatFileDrop | null>(null);
  const dragDepthRef = useRef(0);
  const dropSeqRef = useRef(0);

  const enqueueFile = useCallback((file: File) => {
    dropSeqRef.current += 1;
    setIncomingDropFile({ id: dropSeqRef.current, file });
  }, []);

  const onDragEnter = useCallback((event: DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  }, []);

  const onDragOver = useCallback((event: DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const onDragLeave = useCallback((event: DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(event) && dragDepthRef.current === 0) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  }, []);

  const onDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      const dropped = event.dataTransfer?.files?.[0];
      if (dropped) {
        enqueueFile(dropped);
      }
    },
    [enqueueFile],
  );

  return {
    isDraggingFile,
    incomingDropFile,
    enqueueFile,
    dropzoneBind: {
      onDragEnter,
      onDragOver,
      onDragLeave,
      onDrop,
    },
  };
}

export async function uploadPendingChatAttachment(
  mediaApi: ChatMediaApi,
  pending: PendingChatFile,
): Promise<MessageAttachmentInputDto> {
  const uploaded = await mediaApi.uploadChatMedia(pending.file, 'chat');
  const dims =
    pending.width && pending.height
      ? { width: pending.width, height: pending.height }
      : {};
  if (pending.kind === 'GIF') {
    return {
      type: 'GIF',
      mediaKey: uploaded.mediaKey,
      ...dims,
    };
  }
  return {
    type: 'IMAGE',
    mediaKey: uploaded.mediaKey,
    ...dims,
  };
}
