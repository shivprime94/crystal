import { useState } from 'react';
import { Button } from '@repo/ui-kit/buttons/Button';
import { SECTION_HEADER_ACTION_CLASS } from '@repo/ui-kit/buttons/SectionAddButton';
import { Popover } from '@repo/ui-kit/containers/Popover';
import { notify } from '@repo/ui-kit/feedback/notify';
import { Copy, PageEdit } from '@repo/ui-kit/icons';
import { Tooltip } from '@repo/ui-kit/overlays';
import { cn } from '@repo/ui-kit/utils/cn';
import {
  MAX_ANNOTATION_LENGTH,
  useLayerAnnotation,
} from '@/features/editor/core/hooks/useLayerAnnotation';
import { REPLAY_PRIVATE } from '@/features/observability/replayMasking';
import {
  FORM_LABEL_CLASS,
  FORM_TEXT_AREA_CLASS,
} from '@/shared/components/form/fields';

export function LayerAnnotationAction({ nodeId }: { nodeId: string }) {
  const annotation = useLayerAnnotation(nodeId);
  return annotation ? (
    <AnnotationButton key={annotation.key} annotation={annotation} />
  ) : null;
}

function AnnotationButton({
  annotation,
}: {
  annotation: NonNullable<ReturnType<typeof useLayerAnnotation>>;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [saved, setSaved] = useState(annotation.read);
  const [draft, setDraft] = useState('');
  const [removing, setRemoving] = useState(false);
  const label = saved ? 'Edit developer note' : 'Add developer note';
  const text = draft.trim();

  function save(value: string) {
    if (!annotation.save(saved, value)) return;
    setSaved(value);
    setAnchor(null);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      notify('Developer note copied');
    } catch {
      notify('Could not copy the note. Select the text to copy it manually.', {
        severity: 'error',
      });
    }
  }

  return (
    <>
      <Tooltip label={label}>
        <button
          type='button'
          className={cn(
            SECTION_HEADER_ACTION_CLASS,
            'relative',
            anchor && 'bg-surface-hover',
          )}
          aria-label={label}
          aria-haspopup='dialog'
          aria-expanded={!!anchor}
          onClick={(event) => {
            const current = annotation.read();
            setSaved(current);
            setDraft(current);
            setRemoving(false);
            setAnchor(anchor ? null : event.currentTarget);
          }}
        >
          <PageEdit size={14} aria-hidden='true' />
          {saved && (
            <span className='absolute top-0 right-0 size-1.5 rounded-full bg-primary' />
          )}
        </button>
      </Tooltip>
      {anchor && (
        <Popover
          anchor={anchor}
          placement='bottom-end'
          aria-label='Developer note'
          className='w-72 max-w-[calc(100vw-2rem)] gap-2 p-3'
          onClose={() => setAnchor(null)}
        >
          <label className={cn(FORM_LABEL_CLASS, 'flex flex-col gap-2')}>
            Developer note
            <textarea
              {...REPLAY_PRIVATE}
              autoFocus
              rows={4}
              maxLength={MAX_ANNOTATION_LENGTH}
              className={cn(FORM_TEXT_AREA_CLASS, 'resize-y')}
              placeholder='Describe behavior or implementation details…'
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setRemoving(false);
              }}
            />
          </label>
          <p className='text-caption text-app-label-muted'>
            Only on this device. Copy to share.
          </p>
          <div className='flex items-center justify-end gap-1'>
            {removing ? (
              <>
                <Button variant='ghost' onClick={() => setRemoving(false)}>
                  Cancel
                </Button>
                <Button variant='destructive' onClick={() => save('')}>
                  Remove note
                </Button>
              </>
            ) : (
              <>
                {saved && (
                  <Button
                    variant='ghost'
                    className='mr-auto'
                    onClick={() => setRemoving(true)}
                  >
                    Remove
                  </Button>
                )}
                <Button
                  variant='ghost'
                  disabled={!text}
                  icon={<Copy size={14} />}
                  onClick={copy}
                >
                  Copy
                </Button>
                <Button
                  variant='primary'
                  disabled={!text || text === saved}
                  onClick={() => save(text)}
                >
                  Save
                </Button>
              </>
            )}
          </div>
        </Popover>
      )}
    </>
  );
}
