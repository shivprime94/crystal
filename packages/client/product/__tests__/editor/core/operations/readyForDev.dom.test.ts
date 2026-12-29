import { afterEach, expect, it, vi } from 'vitest';
import { createTestNode } from '@repo/engine/testing';
import { WorkspaceTesting } from '@repo/workspace/testing';
import {
  readyFrameList,
  readyFrameText,
} from '@/features/editor/core/operations/readyForDev';
import { editorStorage } from '@/features/editor/core/storage/editorStorage';

afterEach(() => vi.restoreAllMocks());

it('keeps only IDs on this device, fenced by owner and workspace origin', async () => {
  const doc = await WorkspaceTesting.open({ workspaceId: crypto.randomUUID() });
  try {
    const graph = doc.getPages()[0]!.sceneGraph;
    graph.addNode({ ...createTestNode('frame'), id: 'one', name: 'Card' });
    const write = vi.spyOn(editorStorage, 'set');
    const list = readyFrameList(doc, 'A', 'local');
    expect(list.setReady('one', true)).toBe(true);
    expect(write).toHaveBeenCalledWith(expect.any(String), ['one']);
    expect(readyFrameList(doc, 'B', 'local').read()).toEqual([]);
    expect(readyFrameList(doc, 'A', 'hosted').read()).toEqual([]);
    graph.updateNode('one', { name: 'Card v2' });
    expect(readyFrameList(doc, 'A', 'local').read()[0]?.name).toBe('Card v2');
    graph.removeNode('one');
    expect(list.read()).toEqual([]);
  } finally {
    await doc.destroy();
  }
});

it('rejects non-frames, missing nodes and internal library frames', async () => {
  const doc = await WorkspaceTesting.open({
    workspaceId: crypto.randomUUID(),
    backend: 'compact',
  });
  try {
    const page = doc.getPages()[0]!;
    page.sceneGraph.addNode({ ...createTestNode('rect'), id: 'shape' });
    const internal = doc.getPage(doc.addPage('Internal', { role: 'library' }))!;
    internal.sceneGraph.addNode({ ...createTestNode('frame'), id: 'hidden' });
    const list = readyFrameList(doc, 'A', doc.id);
    for (const id of ['missing', 'shape', 'hidden'])
      expect(list.setReady(id, true)).toBe(false);
    expect(list.read()).toEqual([]);
  } finally {
    await doc.destroy();
  }
});

it('reports a failed device write and leaves saved entries intact', async () => {
  const doc = await WorkspaceTesting.open({ workspaceId: crypto.randomUUID() });
  try {
    const graph = doc.getPages()[0]!.sceneGraph;
    graph.addNode({ ...createTestNode('frame'), id: 'first' });
    graph.addNode({ ...createTestNode('frame'), id: 'second' });
    const list = readyFrameList(doc, 'A', doc.id);
    list.setReady('first', true);
    vi.spyOn(editorStorage, 'set').mockImplementation(() => {});
    expect(list.setReady('second', true)).toBe(false);
    expect(list.read().map(({ id }) => id)).toEqual(['first']);
  } finally {
    await doc.destroy();
  }
});

it('copies names in single lines without frame IDs or workspace links', () => {
  expect(
    readyFrameText([
      { id: 'private', name: 'CTA\nbutton', page: 'Home\tpage' },
    ]),
  ).toBe('Ready for dev\n• Home page / CTA button');
});
