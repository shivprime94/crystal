import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { createTestNode } from '@repo/engine/testing';
import { nodeSceneTargets } from '@repo/engine/scene';
import { renderWithDoc } from '../../../../../_test-utils';
import { CanvasContextMenu } from '@/features/editor/ui/editor/canvas/canvas-context-menu';
import { EditorTabsProvider } from '@/features/editor/core/hooks/useEditorTabs';
import {
  attachSceneGraph,
  useSceneStore,
} from '@/features/editor/core/stores/scene';
import { useActivePageStore } from '@/features/editor/core/stores/activePage';
import { useSelectionStore } from '@/features/editor/core/stores/selection';
import {
  createSceneSelection,
  sceneSelectionNodeIds,
} from '@/features/editor/core/selection/sceneSelection';
import { readyFrameList } from '@/features/editor/core/operations/readyForDev';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSelectionStore.setState({ selection: createSceneSelection() });
  useActivePageStore.getState().setActivePageId(null);
  useSceneStore.setState({ graph: null, version: 0, structuralVersion: 0 });
});

async function setupMenu() {
  const result = await renderWithDoc(
    <EditorTabsProvider ownerId='owner'>
      <CanvasContextMenu.Root>
        <CanvasContextMenu.Trigger>
          <div>canvas surface</div>
        </CanvasContextMenu.Trigger>
        <CanvasContextMenu.Content>
          <CanvasContextMenu.ReadyForDevMenu />
        </CanvasContextMenu.Content>
      </CanvasContextMenu.Root>
    </EditorTabsProvider>,
    {
      setup(doc) {
        const page = doc.getPages()[0]!;
        const graph = page.sceneGraph;
        graph.addNode({
          ...createTestNode('frame'),
          id: 'header',
          name: 'Header',
        });
        graph.addNode({ ...createTestNode('rect'), id: 'rect' });
        attachSceneGraph(graph);
        useActivePageStore.getState().setActivePageId(page.id);
        useSelectionStore.getState().setSelection(nodeSceneTargets(['header']));
      },
    },
  );
  async function open() {
    fireEvent.contextMenu(screen.getByText('canvas surface'));
    await result.user.click(
      await screen.findByRole('menuitem', { name: 'Ready for dev' }),
    );
    await screen.findByText('Personal list on this device');
  }
  return { ...result, open };
}

it('marks and removes a frame locally and copies its current page and name', async () => {
  const { doc, open, user } = await setupMenu();
  const clipboard = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);
  const before = doc.undo.undoStackLength;
  await open();
  await user.click(screen.getByRole('menuitem', { name: 'Mark frame ready' }));
  await open();
  expect(
    screen.getByText('Header').closest('[data-replay-private]'),
  ).toBeTruthy();
  await user.click(screen.getByRole('menuitem', { name: 'Copy list' }));
  expect(clipboard).toHaveBeenCalledWith(
    `Ready for dev\n• ${doc.getPages()[0]!.name} / Header`,
  );
  await open();
  await user.click(
    screen.getByRole('menuitem', { name: 'Remove frame from list' }),
  );
  await open();
  expect(screen.queryByText('Copy list')).toBeNull();
  expect(doc.undo.undoStackLength).toBe(before);
});

it('opens a ready frame on another page from a non-frame selection', async () => {
  const { doc, open, user } = await setupMenu();
  const second = doc.getPage(doc.addPage('Flows'))!;
  second.sceneGraph.addNode({
    ...createTestNode('frame'),
    id: 'cart',
    name: 'Checkout',
  });
  expect(readyFrameList(doc, 'owner', doc.id).setReady('cart', true)).toBe(
    true,
  );
  act(() =>
    useSelectionStore.getState().setSelection(nodeSceneTargets(['rect'])),
  );
  await open();
  expect(screen.queryByText('Mark frame ready')).toBeNull();
  await user.click(screen.getByRole('menuitem', { name: /Checkout/ }));
  expect(useActivePageStore.getState().activePageId).toBe(second.id);
  expect([
    ...sceneSelectionNodeIds(useSelectionStore.getState().selection),
  ]).toEqual(['cart']);
});
