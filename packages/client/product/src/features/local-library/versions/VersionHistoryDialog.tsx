import { useState } from 'react';
import { Button } from '@repo/ui-kit/buttons/Button';
import { FIELD_SURFACE_CLASS } from '@repo/ui-kit/inputs/fieldSurface';
import { FormDialog } from '@/features/workspace-dashboard/shared/form-dialog';
import { REPLAY_PRIVATE } from '@/features/observability/replayMasking';
import type { LocalVersionHistory } from './localVersionHistory';
import { useLocalVersions } from './useLocalVersions';

export function VersionHistoryDialog({
  history,
  onClose,
}: {
  history: LocalVersionHistory;
  onClose(): void;
}) {
  const [name, setName] = useState('');
  const { versions, save, restore, restoreCopy } = useLocalVersions(history);
  const busy = save.isPending || restore.busy;
  const canSave =
    !!name.trim() && !busy && versions.isSuccess && !restore.pending;
  return (
    <FormDialog.Root
      ariaLabel='Version history'
      closeOnOutsideClick={false}
      onClose={() => {
        if (!busy) onClose();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) {
          restore.discardPending();
          save.mutate(name, { onSuccess: () => setName('') });
        }
      }}
    >
      <FormDialog.Header
        title='Version history'
        closeDisabled={busy}
        onClose={onClose}
      />
      <FormDialog.Body className='gap-3 text-label text-foreground'>
        <p className='text-foreground-muted'>
          Versions are .crystal snapshots on this device. They exclude comments
          and undo history. Restoring opens a new copy in Drafts.
        </p>
        <div className='flex gap-2'>
          <input
            aria-label='Version name'
            placeholder='Version name'
            value={name}
            maxLength={256}
            disabled={busy || !!restore.pending}
            className={`${FIELD_SURFACE_CLASS} h-[30px] min-w-0 flex-1 rounded-md px-2 focus-visible:ring-2 focus-visible:ring-foreground/30 focus-visible:outline-none`}
            onChange={(event) => setName(event.target.value)}
          />
          <Button
            type='submit'
            variant='primary'
            disabled={!canSave}
            busy={save.isPending}
          >
            {save.isPending ? 'Saving…' : 'Save version'}
          </Button>
        </div>
        {versions.isPending ? <p role='status'>Loading versions…</p> : null}
        {versions.isError ? (
          <div role='alert'>
            Couldn’t load versions.{' '}
            <Button onClick={() => void versions.refetch()}>Retry</Button>
          </div>
        ) : null}
        {save.isError ? (
          <p role='alert'>
            Couldn’t save this version. Check the space on your device and try
            again.
          </p>
        ) : null}
        {restore.error ? (
          <p role='alert'>
            Couldn’t restore this version. The current file is unchanged.
          </p>
        ) : null}
        {restore.busy ? <p role='status'>Creating a copy in Drafts…</p> : null}
        {restore.pending ? (
          <div className='flex flex-col gap-2'>
            <p role='status'>
              The copy is in Drafts. Check these changes when it opens.
            </p>
            <ul
              className='max-h-32 overflow-auto text-foreground-muted'
              {...REPLAY_PRIVATE}
            >
              {restore.pending.warnings.map((warning, i) => (
                <li key={i}>{warning.reason}</li>
              ))}
            </ul>
            <Button variant='primary' onClick={restore.accept}>
              Open copy
            </Button>
          </div>
        ) : null}
        {versions.data?.length === 0 ? (
          <p className='py-4 text-center text-foreground-muted'>
            No saved versions yet
          </p>
        ) : null}
        <ol
          className='max-h-[40vh] divide-y divide-[var(--panel-separator)] overflow-auto'
          aria-label='Saved versions'
        >
          {versions.data?.map((entry) => (
            <li
              key={entry.id}
              className='flex items-center justify-between gap-3 py-2'
            >
              <div className='min-w-0'>
                <p className='truncate font-medium' {...REPLAY_PRIVATE}>
                  {entry.name}
                </p>
                <time
                  className='text-foreground-muted'
                  dateTime={new Date(entry.savedAt).toISOString()}
                >
                  {new Date(entry.savedAt).toLocaleString()}
                </time>
              </div>
              <Button
                ref={restore.triggerRef}
                className='shrink-0'
                disabled={busy || !!restore.pending}
                aria-label={`Restore ${entry.name} as copy`}
                onClick={() => {
                  save.reset();
                  restoreCopy(entry.id);
                }}
              >
                Restore as copy
              </Button>
            </li>
          ))}
        </ol>
      </FormDialog.Body>
    </FormDialog.Root>
  );
}
