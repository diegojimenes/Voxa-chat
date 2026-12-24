const GROUP_WINDOW_MS = 5 * 60 * 1000;

export interface GroupableMessageMeta {
  authorId: string;
  createdAt: string;
}

/**
 * Agrupa mensagens consecutivas do mesmo autor enviadas dentro de 5 minutos
 * no mesmo dia local, evitando repetição visual de avatar e cabeçalho.
 */
export function isGroupedWithPrevious(
  previous: GroupableMessageMeta | undefined,
  current: GroupableMessageMeta,
): boolean {
  if (!previous) return false;
  if (previous.authorId !== current.authorId) return false;

  const prevMs = Date.parse(previous.createdAt);
  const currMs = Date.parse(current.createdAt);
  if (Number.isNaN(prevMs) || Number.isNaN(currMs)) return false;

  const delta = currMs - prevMs;
  if (delta < 0 || delta > GROUP_WINDOW_MS) return false;

  const prevDate = new Date(prevMs);
  const currDate = new Date(currMs);
  return (
    prevDate.getFullYear() === currDate.getFullYear() &&
    prevDate.getMonth() === currDate.getMonth() &&
    prevDate.getDate() === currDate.getDate()
  );
}
