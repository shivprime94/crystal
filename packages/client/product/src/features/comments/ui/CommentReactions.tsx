import { useRef, useState } from 'react';
import {
  COMMENT_REACTIONS,
  type CommentAuthor,
  type CommentMessage,
  type CommentReactionEmoji,
} from '@repo/workspace';
import { PlusCircle } from '@repo/ui-kit/icons';
import { cn } from '@repo/ui-kit/utils/cn';
import { commentAuthorName } from './commentCopy';

const labels: Record<CommentReactionEmoji, string> = {
  '👍': 'Thumbs up',
  '❤️': 'Heart',
  '🎉': 'Celebrate',
  '😂': 'Laugh',
  '👀': 'Eyes',
  '✅': 'Check mark',
};

export type MessageReactionHandler = (
  messageId: string,
  emoji: CommentReactionEmoji,
) => void;

const action =
  'inline-flex h-6 items-center justify-center gap-1 rounded-full px-1.5 text-[12px] text-[var(--dashboard-text-secondary)] hover:bg-[var(--dashboard-hover)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-current aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-current';

export function CommentReactions({
  message,
  viewer,
  onReact,
}: {
  message: CommentMessage;
  viewer: CommentAuthor | null;
  onReact: MessageReactionHandler;
}) {
  const [expanded, setExpanded] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const canReact = viewer?.kind === 'person';
  const mine = (emoji: CommentReactionEmoji) =>
    canReact &&
    !!message.reactions
      ?.find((reaction) => reaction.emoji === emoji)
      ?.authors.some((author) => author.accountId === viewer.accountId);
  if (!canReact && !message.reactions?.length) return null;
  const close = () => {
    setExpanded(false);
    trigger.current?.focus();
  };
  return (
    <div
      className='mt-1 flex flex-wrap items-center gap-1'
      role='group'
      aria-label={`Reactions to message by ${commentAuthorName(message.author)}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) {
          event.stopPropagation();
          close();
        }
      }}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setExpanded(false);
      }}
    >
      {message.reactions?.map(({ emoji, authors }) => {
        const description = `${labels[emoji]}, ${authors.length} — ${authors.map(commentAuthorName).join(', ')}`;
        const content = (
          <>
            <span aria-hidden>{emoji}</span>
            <span className='tabular-nums'>{authors.length}</span>
          </>
        );
        const className = cn(action, 'bg-[var(--dashboard-control)]');
        return canReact ? (
          <button
            key={emoji}
            type='button'
            className={className}
            title={description}
            aria-label={description}
            aria-pressed={mine(emoji)}
            onClick={() => {
              if (authors.length === 1 && mine(emoji)) trigger.current?.focus();
              onReact(message.id, emoji);
            }}
          >
            {content}
          </button>
        ) : (
          <span
            key={emoji}
            role='img'
            className={className}
            title={description}
            aria-label={description}
          >
            {content}
          </span>
        );
      })}
      {canReact ? (
        <button
          ref={trigger}
          type='button'
          aria-label='Add reaction'
          title='Add reaction'
          aria-expanded={expanded}
          className={cn(action, 'aria-expanded:bg-[var(--dashboard-hover)]')}
          onClick={() => setExpanded(!expanded)}
        >
          <PlusCircle size={14} strokeWidth={1.5} aria-hidden />
          {!message.reactions?.length ? 'React' : null}
        </button>
      ) : null}
      {canReact && expanded ? (
        <div
          role='group'
          aria-label='Choose a reaction'
          className='flex w-full flex-wrap items-center gap-1 py-1'
        >
          {COMMENT_REACTIONS.map((emoji) => (
            <button
              type='button'
              key={emoji}
              className={cn(action, 'size-7 px-0 text-[16px]')}
              aria-label={labels[emoji]}
              title={labels[emoji]}
              aria-pressed={mine(emoji)}
              onClick={() => {
                close();
                onReact(message.id, emoji);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
