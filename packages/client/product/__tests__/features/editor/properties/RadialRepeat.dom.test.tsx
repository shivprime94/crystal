import { afterEach, expect, it } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { createTestNode } from '@repo/engine/testing';
import { nodeSceneTargets } from '@repo/engine/scene';
import { PrimaryPropertiesPanel } from '@/features/editor/templates/primary/PropertiesPanel';
import { attachSceneGraph } from '@/features/editor/core/stores/scene';
import { useSelectionStore } from '@/features/editor/core/stores/selection';
import { renderWithDoc } from '../../../_test-utils';

afterEach(() => cleanup());

it('previews locally, then applies the chosen radius, count and rotation', async () => {
  const { user, doc } = await renderWithDoc(<PrimaryPropertiesPanel />, {
    setup(d) {
      const graph = d.getPages()[0]!.sceneGraph;
      graph.addNode({
        ...createTestNode('rect', { transform: { width: 8, height: 20 } }),
        id: 'tick',
      });
      attachSceneGraph(graph);
      useSelectionStore.getState().setSelection(nodeSceneTargets(['tick']));
    },
  });
  const graph = doc.getPages()[0]!.sceneGraph;
  const before = doc.undo.undoStackLength;
  await user.click(screen.getByRole('button', { name: 'Radial repeat' }));
  for (const [label, value] of [
    ['Total shapes', '4'],
    ['Repeat radius', '50'],
  ]) {
    const input = screen.getByLabelText(label);
    await user.click(input);
    await user.clear(input);
    await user.type(input, value + '{Enter}');
  }
  await user.click(screen.getByText('Rotate copies'));
  expect(
    screen
      .getByRole('img', { name: 'Radial placement preview' })
      .querySelectorAll('rect'),
  ).toHaveLength(4);
  expect(graph.getRootIds()).toEqual(['tick']);
  expect(doc.undo.undoStackLength).toBe(before);
  await user.click(screen.getByRole('button', { name: 'Create 3 copies' }));
  await waitFor(() => expect(graph.getRootIds()).toHaveLength(4));
  const second = graph.getNode(graph.getRootIds()[1])!;
  expect(second.components.transform).toMatchObject({
    x: 50,
    y: 50,
    rotation: 0,
  });
  expect(doc.undo.undoStackLength).toBe(before + 1);
  expect(screen.queryByText('Radial repeat')).toBeNull();
});
