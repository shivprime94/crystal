import { afterEach, expect, it, vi } from 'vitest';
import { nodeSceneTargets } from '@repo/engine/scene';
import { createTestNode } from '@repo/engine/testing';
import { PreparedDuplicateForest } from '@repo/engine/operations';
import { DEFAULT_FLEX_LAYOUT } from '@repo/engine/layout';
import { openEditorDoc } from '../../../_editorDoc';
import {
  radialPlacements,
  radialRepeat,
} from '@/features/editor/core/operations/radialRepeat';
import { useSelectionStore } from '@/features/editor/core/stores/selection';
import { sceneSelectionNodeIds } from '@/features/editor/core/selection/sceneSelection';
import {
  bindWorkspaceEditAuthority,
  createWorkspaceEditAuthority,
} from '@/features/editor/core/workspace/workspaceEditAuthority';

const options = { count: 4, radius: 30, rotate: true };
const cleanups: (() => void)[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  useSelectionStore.getState().setSelection([]);
});

async function setup({ locked = false, flow = false } = {}) {
  const editor = await openEditorDoc('radial');
  cleanups.push(editor.cleanup);
  const { doc, graph } = editor;
  await doc.atomic('seed', () => {
    const frame = createTestNode('frame', {
      children: { flexLayout: flow ? DEFAULT_FLEX_LAYOUT : null },
    });
    frame.id = 'frame';
    frame.components.appearance.locked = locked;
    graph.addNode(frame);
    const source = createTestNode('rect', {
      transform: { x: 40, y: 10, width: 8, height: 20, rotation: 15 },
    });
    graph.addNode({ ...source, id: 'tick' }, 'frame');
    graph.addNode({ ...createTestNode('rect'), id: 'other' }, 'frame');
  });
  doc.undo.stopCapturing();
  useSelectionStore.getState().setSelection(nodeSceneTargets(['tick']));
  return editor;
}

it('places editable siblings clockwise and undoes the entire repeat in one step', async () => {
  const { doc, graph } = await setup();
  const before = doc.undo.undoStackLength;
  expect(await radialRepeat('tick', options)).toBe(true);
  const ids = [
    ...sceneSelectionNodeIds(useSelectionStore.getState().selection),
  ];
  expect(ids).toHaveLength(4);
  expect(graph.getChildIds('frame')).toEqual([...ids, 'other']);
  expect(
    ids.map((id) => graph.getNode(id)!.components.transform),
  ).toMatchObject([
    { x: 40, y: 10, rotation: 15 },
    { x: 70, y: 40, rotation: 105 },
    { x: 40, y: 70, rotation: -165 },
    { x: 10, y: 40, rotation: -75 },
  ]);
  expect(doc.undo.undoStackLength).toBe(before + 1);
  doc.undo.undo();
  expect(graph.getChildIds('frame')).toEqual(['tick', 'other']);
  doc.undo.redo();
  expect(graph.getChildIds('frame')).toEqual([...ids, 'other']);
});

it('keeps the source angle when rotation is off', async () => {
  const { graph } = await setup();
  await radialRepeat('tick', { ...options, rotate: false });
  for (const id of graph.getChildIds('frame').slice(0, 4))
    expect(graph.getNode(id)?.components.transform.rotation).toBe(15);
});

it('rolls back the earlier copies when a later duplicate fails', async () => {
  const { doc, graph } = await setup();
  const before = doc.undo.undoStackLength;
  const materialize = PreparedDuplicateForest.prototype.materialize;
  vi.spyOn(PreparedDuplicateForest.prototype, 'materialize')
    .mockImplementationOnce(materialize)
    .mockImplementationOnce(() => {
      throw new Error('Failure');
    });
  await expect(radialRepeat('tick', options)).rejects.toThrow();
  expect(graph.getChildIds('frame')).toEqual(['tick', 'other']);
  expect(doc.undo.undoStackLength).toBe(before);
});

it.each([{ locked: true }, { flow: true }])(
  'refuses a locked or flow-owned layer %o',
  async (constraints) => {
    const { graph } = await setup(constraints);
    expect(await radialRepeat('tick', options)).toBe(false);
    expect(graph.getChildIds('frame')).toEqual(['tick', 'other']);
  },
);

it('rechecks selection when the command runs and refuses read-only files', async () => {
  const { graph, doc } = await setup();
  const pending = radialRepeat('tick', options);
  useSelectionStore.getState().setSelection(nodeSceneTargets(['other']));
  expect(await pending).toBe(false);
  useSelectionStore.getState().setSelection(nodeSceneTargets(['tick']));
  cleanups.push(
    bindWorkspaceEditAuthority(doc, createWorkspaceEditAuthority()),
  );
  expect(await radialRepeat('tick', options)).toBe(false);
  expect(graph.getChildIds('frame')).toEqual(['tick', 'other']);
});

it('rejects invalid patterns before allocating duplicates', () => {
  for (const count of [NaN, 1, 2.5, 65, Infinity])
    expect(radialPlacements({ ...options, count })).toEqual([]);
  for (const radius of [0, -1, NaN, Infinity])
    expect(radialPlacements({ ...options, radius })).toEqual([]);
});
