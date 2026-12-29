import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, screen } from '@testing-library/react';
import { createTestNode } from '@repo/engine/testing';
import { nodeSceneTarget } from '@repo/engine/scene';
import { notify } from '@repo/ui-kit/feedback/notify';
import { PrimaryPropertiesPanel } from '@/features/editor/templates/primary/PropertiesPanel';
import { attachSceneGraph } from '@/features/editor/core/stores/scene';
import { useSelectionStore } from '@/features/editor/core/stores/selection';
import { renderWithDoc } from '../../../_test-utils';

vi.mock('@repo/ui-kit/feedback/notify', () => ({ notify: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function select(...ids: string[]) {
  useSelectionStore
    .getState()
    .setSelection(ids.map((id) => nodeSceneTarget(id)));
}

async function renderInspector() {
  return renderWithDoc(<PrimaryPropertiesPanel />, {
    setup(doc) {
      const { sceneGraph } = doc.getPages()[0]!;
      for (const width of [48, 124]) {
        const node = createTestNode('rect', { transform: { width } });
        node.id = String(width);
        node.components.appearance.locked = true;
        sceneGraph.addNode(node);
      }
      attachSceneGraph(sceneGraph);
      select('48');
    },
  });
}

it('previews and copies the current locked layer without writing to the document', async () => {
  const { user, doc } = await renderInspector();
  const before = doc.undo.undoStackLength;
  const clipboard = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);
  await user.click(screen.getByRole('button', { name: 'CSS' }));
  expect(screen.getByRole('code').textContent).toContain('width: 48px;');
  expect(screen.getByRole('code').hasAttribute('data-replay-private')).toBe(
    true,
  );
  act(() => select('124'));
  const preview = screen.getByRole('code').textContent;
  expect(preview).toContain('width: 124px;');
  await user.click(screen.getByRole('button', { name: 'Copy CSS' }));
  expect(clipboard).toHaveBeenCalledWith(preview);
  expect(doc.undo.undoStackLength).toBe(before);
  act(() => select('124', '48'));
  expect(screen.queryByRole('button', { name: 'Copy CSS' })).toBeNull();
});

it('opens the code for manual selection when clipboard access fails', async () => {
  const { user } = await renderInspector();
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
    new Error('Denied'),
  );
  await user.click(screen.getByRole('button', { name: 'Copy CSS' }));
  expect(screen.getByRole('code').textContent).toContain('width: 48px;');
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('manually'), {
    severity: 'error',
  });
});
