import { useState } from 'react';
import type { BaseNode } from '@repo/engine/nodes';
import { SECTION_HEADER_ACTION_CLASS } from '@repo/ui-kit/buttons/SectionAddButton';
import { notify } from '@repo/ui-kit/feedback/notify';
import { Copy } from '@repo/ui-kit/icons';
import { Tooltip } from '@repo/ui-kit/overlays';
import { inspectLayerCss } from '@/features/editor/core/operations/inspectLayerCss';
import { REPLAY_PRIVATE } from '@/features/observability/replayMasking';
import { PropertiesSection } from '../components/Section';

export function LayerCssSection({ node }: { node: BaseNode }) {
  const [open, setOpen] = useState(false);
  const preview = open ? inspectLayerCss(node) : null;

  async function copy() {
    const { css, omitted } = preview ?? inspectLayerCss(node);
    try {
      await navigator.clipboard.writeText(css);
      notify(
        omitted.length ? 'Copied CSS for supported properties' : 'CSS copied',
      );
    } catch {
      setOpen(true);
      notify('Could not copy CSS. Select the code to copy it manually.', {
        severity: 'error',
      });
    }
  }

  return (
    <PropertiesSection
      label='CSS'
      open={open}
      onOpenChange={setOpen}
      action={
        <Tooltip label='Copy CSS'>
          <button
            type='button'
            className={SECTION_HEADER_ACTION_CLASS}
            aria-label='Copy CSS'
            onClick={copy}
          >
            <Copy size={14} aria-hidden='true' />
          </button>
        </Tooltip>
      }
    >
      {preview && (
        <div className='flex min-w-0 flex-col gap-1.5'>
          <p className='text-caption text-app-label-muted'>
            Current size and styles of this layer
          </p>
          <pre className='select-all whitespace-pre-wrap break-words rounded-md bg-bg-secondary p-2 font-mono text-caption leading-relaxed text-foreground'>
            <code {...REPLAY_PRIVATE}>{preview.css}</code>
          </pre>
          {preview.omitted.length > 0 && (
            <p className='text-caption text-app-label-muted'>
              Omitted {preview.omitted.join(', ')}.
            </p>
          )}
        </div>
      )}
    </PropertiesSection>
  );
}
