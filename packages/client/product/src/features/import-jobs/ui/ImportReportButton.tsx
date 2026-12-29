import { useState } from 'react';
import { Button } from '@repo/ui-kit/buttons/Button';
import { Dialog } from '@repo/ui-kit/containers/Dialog';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from '@repo/ui-kit/icons';
import { useCanvasPorts } from '@/features/editor/core/hooks/useCanvasState';
import { selectAndFrameNodes } from '@/features/editor/core/operations/viewport/selectAndFrameNodes';
import { useOptionalCanvasSession } from '@/features/editor/core/workspace/CanvasSessionContext';
import { useWorkspaceDoc } from '@/features/editor/core/workspace/WorkspaceDocContext';
import { REPLAY_PRIVATE } from '@/features/observability/replayMasking';
import type { ImportReport } from '../core/importReport';

const PAGE_SIZE = 15;

export function ImportReportButton({ report }: { report: ImportReport }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('');
  const [offset, setOffset] = useState(0);
  const [missing, setMissing] = useState(false);
  const doc = useWorkspaceDoc();
  const canvas = useOptionalCanvasSession();
  const ports = useCanvasPorts();
  const warnings = report.categories.get(category) ?? report.warnings;
  const lookup = open ? doc.createNodePageLookup() : undefined;
  const userPages = open
    ? new Set(doc.getUserPages().map((page) => page.id))
    : null;
  const close = () => {
    setMissing(false);
    setOpen(false);
  };
  const showLayer = (id: string) => {
    if (canvas && !canvas.binding.isCurrent()) return;
    if (selectAndFrameNodes(doc, [id], ports, canvas)) close();
    else setMissing(true);
  };
  const changePage = (start: number) => {
    setOffset(start);
    setMissing(false);
  };

  return (
    <>
      <Button
        className='pointer-events-auto shrink-0 gap-1.5'
        onClick={() => setOpen(true)}
        aria-haspopup='dialog'
      >
        <AlertTriangle size={14} aria-hidden='true' />
        Import report
        <span className='text-foreground-secondary tabular-nums'>
          {report.warnings.length}
        </span>
      </Button>
      {open && (
        <Dialog
          open
          onClose={close}
          ariaLabel='Figma import report'
          className='pointer-events-auto flex max-h-[85vh] w-[520px] max-w-[calc(100vw-32px)] flex-col'
        >
          <header className='flex flex-col gap-1 p-4'>
            <h2 className='text-title font-medium'>Figma import report</h2>
            <p className='text-label text-foreground-muted'>
              Review what changed or was skipped. Select a layer to find it on
              the canvas.
            </p>
            <select
              className='mt-2 h-[30px] rounded-md bg-app-control px-2 text-label'
              aria-label='Filter changes'
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                changePage(0);
              }}
            >
              <option value=''>All changes ({report.warnings.length})</option>
              {Array.from(report.categories, ([feature, group]) => (
                <option value={feature} key={feature}>
                  {feature} ({group.length})
                </option>
              ))}
            </select>
          </header>
          <ul
            {...REPLAY_PRIVATE}
            key={JSON.stringify([offset, category])}
            className='min-h-0 divide-y divide-border overflow-y-auto border-y border-border px-4'
          >
            {warnings
              .slice(offset, offset + PAGE_SIZE)
              .map(({ feature, reason, nodeId }, index) => {
                const owners = nodeId && lookup ? lookup(nodeId) : [];
                const page =
                  owners.length === 1 && userPages?.has(owners[0]!)
                    ? doc.getPage(owners[0]!)
                    : null;
                const node =
                  page && nodeId ? page.sceneGraph.getNode(nodeId) : null;
                return (
                  <li key={offset + index} className='py-3 text-label'>
                    <div className='flex items-center justify-between gap-3'>
                      <span className='font-medium'>{feature}</span>
                      {node && page && (
                        <button
                          type='button'
                          className='flex min-w-0 items-center gap-1 text-foreground-secondary hover:underline'
                          onClick={() => showLayer(node.id)}
                        >
                          <span className='truncate'>
                            {page.name} / {node.name}
                          </span>
                          <ExternalLink
                            aria-hidden='true'
                            size={12}
                            className='shrink-0'
                          />
                        </button>
                      )}
                    </div>
                    <p className='mt-1 break-words text-foreground-muted'>
                      {reason}
                    </p>
                  </li>
                );
              })}
          </ul>
          {missing && (
            <p role='status' className='px-4 pt-2 text-label'>
              This layer is no longer available.
            </p>
          )}
          <footer className='flex items-center gap-1 p-3'>
            {warnings.length > PAGE_SIZE && (
              <>
                <Button
                  aria-label='Previous changes'
                  disabled={!offset}
                  onClick={() => changePage(offset - PAGE_SIZE)}
                >
                  <ChevronLeft size={14} />
                </Button>
                <span
                  aria-live='polite'
                  className='px-2 text-label tabular-nums'
                >
                  {offset + 1}–{Math.min(offset + PAGE_SIZE, warnings.length)}{' '}
                  of {warnings.length}
                </span>
                <Button
                  aria-label='Next changes'
                  disabled={offset + PAGE_SIZE >= warnings.length}
                  onClick={() => changePage(offset + PAGE_SIZE)}
                >
                  <ChevronRight size={14} />
                </Button>
              </>
            )}
            <Button variant='primary' className='ml-auto' onClick={close}>
              Done
            </Button>
          </footer>
        </Dialog>
      )}
    </>
  );
}
