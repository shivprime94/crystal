import { Button } from '@repo/ui-kit/buttons/Button';
import { Component } from '@repo/ui-kit/icons';
import { FIELD_SURFACE_CLASS } from '@repo/ui-kit/inputs/fieldSurface';
import { FormDialog } from '@/features/workspace-dashboard/shared/form-dialog';
import { REPLAY_PRIVATE } from '@/features/observability/replayMasking';
import type { LocalComponentLibrary } from '../../core/components/localComponentLibrary';
import { useLocalComponents } from '../../core/hooks/useLocalComponents';

export function LocalComponentsDialog({
  library,
  onClose,
}: {
  library: LocalComponentLibrary;
  onClose(): void;
}) {
  const { files, file, select, components, insert } = useLocalComponents(
    library,
    onClose,
  );
  const busy = insert.isPending;
  return (
    <FormDialog.Root
      ariaLabel='Local components'
      closeOnOutsideClick={false}
      onClose={() => {
        if (!busy) onClose();
      }}
      onSubmit={(event) => event.preventDefault()}
    >
      <FormDialog.Header
        title='Local components'
        closeDisabled={busy}
        onClose={onClose}
      />
      <FormDialog.Body className='gap-3 text-label text-foreground'>
        <p className='text-foreground-muted'>
          Insert a copy with its variants and nested components. Later changes
          in the source file won’t sync.
        </p>
        {files.isPending ? <p role='status'>Loading files…</p> : null}
        {files.isError ? (
          <p role='alert'>
            Couldn’t load local files.{' '}
            <Button onClick={() => void files.refetch()}>Retry</Button>
          </p>
        ) : null}
        {files.data?.length === 0 ? (
          <p>No other files in this library.</p>
        ) : null}
        {files.data?.length ? (
          <select
            aria-label='Source file'
            value={file?.id ?? ''}
            disabled={busy}
            className={`${FIELD_SURFACE_CLASS} h-[32px] w-full rounded-md px-2 focus-visible:ring-2 focus-visible:ring-foreground/30`}
            {...REPLAY_PRIVATE}
            onChange={(event) => select(event.target.value)}
          >
            <option value='' disabled>
              Choose a file…
            </option>
            {files.data.map((source) => (
              <option key={source.id} value={source.id}>
                {source.name}
              </option>
            ))}
          </select>
        ) : null}
        {file && components.isPending ? (
          <p role='status'>Loading components…</p>
        ) : null}
        {components.isError ? (
          <p role='alert'>
            Couldn’t open this file.{' '}
            <Button onClick={() => void components.refetch()}>Retry</Button>
          </p>
        ) : null}
        {components.data?.length === 0 ? (
          <p>This file has no components.</p>
        ) : null}
        {insert.isError ? (
          <p role='alert'>
            Couldn’t insert this component. Check that its nested components and
            assets are available. Linked tokens and font overrides aren’t
            supported.
          </p>
        ) : null}
        {components.data?.length ? (
          <ul
            className='max-h-[40vh] divide-y divide-[var(--panel-separator)] overflow-auto'
            aria-label='Components'
            {...REPLAY_PRIVATE}
          >
            {components.data.map((entry) => (
              <li
                key={JSON.stringify([entry.pageId, entry.componentSetId])}
                className='flex items-center gap-3 py-2'
              >
                <Component aria-hidden size={16} strokeWidth={1.5} />
                <div className='min-w-0 flex-1'>
                  <p className='truncate font-medium'>{entry.name}</p>
                  <p className='truncate text-foreground-muted'>
                    {entry.revealable ? entry.pageName : 'Library'} ·{' '}
                    {entry.variantCount}{' '}
                    {entry.variantCount === 1 ? 'variant' : 'variants'}
                  </p>
                </div>
                <Button
                  type='button'
                  variant='primary'
                  aria-label={`Insert ${entry.name}`}
                  disabled={busy}
                  busy={busy && insert.variables === entry}
                  onClick={() => insert.mutate(entry)}
                >
                  Insert
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </FormDialog.Body>
    </FormDialog.Root>
  );
}
