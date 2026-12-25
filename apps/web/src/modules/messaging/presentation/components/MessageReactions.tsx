import type { MessageReactionSummaryDto } from '@voxa/contracts';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '😮', '😢'];

export interface MessageReactionsProps {
  reactions?: MessageReactionSummaryDto[];
  onToggle: (emoji: string) => void;
}

export function MessageReactions({ reactions = [], onToggle }: MessageReactionsProps) {
  return (
    <div className="voxa-message-reactions" aria-label="Reações da mensagem">
      {reactions.map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          className={`voxa-message-reaction ${reaction.reactedByMe ? 'voxa-message-reaction--mine' : ''}`}
          aria-pressed={reaction.reactedByMe}
          onClick={() => onToggle(reaction.emoji)}
        >
          <span>{reaction.emoji}</span>
          <span>{reaction.count}</span>
        </button>
      ))}
      <div className="voxa-message-reaction-picker">
        {QUICK_REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className="voxa-message-reaction-picker__item"
            aria-label={`Reagir com ${emoji}`}
            onClick={() => onToggle(emoji)}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
