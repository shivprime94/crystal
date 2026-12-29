import { expect, it, vi } from 'vitest';
import { createLocalWorkspaceCatalog } from '@repo/workspace';
import { createTestNode } from '@repo/engine/testing';
import { createWorkspaceDocumentService } from '@/features/workspace-runtime/workspaceDocumentService';
import { localVersionHistory } from '@/features/local-library/versions/localVersionHistory';
import { localLibraryFixture } from '../workspace-runtime/_library';

async function setup() {
  const lib = localLibraryFixture();
  const catalog = await createLocalWorkspaceCatalog({
    storage: lib.storage,
    values: lib.values,
    origin: lib.ref.origin,
    bootstrapUserId: lib.ref.origin.accountId,
    seedWorkspace: false,
  });
  const documents = createWorkspaceDocumentService({ localLibrary: lib.host });
  const opened = await documents.open(lib.ref, new AbortController().signal);
  const { userId } = await catalog.getLocalIdentity();
  return {
    lib,
    catalog,
    documents,
    doc: opened.doc,
    history: localVersionHistory(opened.doc, catalog)!,
    options: { catalog, location: { kind: 'draft' as const, userId } },
    async close() {
      await opened.close();
      await documents.flush();
      await catalog.destroy();
    },
  };
}

it('restores the saved design in a separate local draft without reverting later edits', async () => {
  const f = await setup();
  try {
    const graph = f.doc.getPages()[0]!.sceneGraph;
    const box = createTestNode('rect', {
      transform: { x: 25, y: 30, width: 80, height: 60 },
    });
    await f.doc.atomic('Add box', () => {
      graph.addNode(box);
    });
    await f.history.save('  Before edits  ');
    await f.doc.atomic('Move box', () => {
      graph.updateComponent(box.id, 'transform', { x: 150 });
    });
    await f.history.save('After edits');
    const history = localVersionHistory(f.doc, f.catalog)!;
    const versions = await history.list();
    expect(versions.map((entry) => entry.name)).toEqual([
      'After edits',
      'Before edits',
    ]);
    const copy = await history.restore(versions[1]!.id, f.options);
    await copy.dispose();
    expect(copy.workspaceId).not.toBe(f.doc.id);
    const opened = await f.documents.open(
      { ...f.lib.ref, workspaceId: copy.workspaceId },
      new AbortController().signal,
    );
    try {
      expect(
        opened.doc.getPages()[0]!.sceneGraph.getNode(box.id)?.components
          .transform.x,
      ).toBe(25);
      expect(graph.getNode(box.id)?.components.transform.x).toBe(150);
      expect(await localVersionHistory(opened.doc, f.catalog)!.list()).toEqual(
        [],
      );
    } finally {
      await opened.close();
    }
  } finally {
    await f.close();
  }
});

it('keeps versions from concurrent saves and refuses another library’s catalog', async () => {
  const f = await setup();
  const other = await setup();
  try {
    expect(localVersionHistory(f.doc, other.catalog)).toBeNull();
    await Promise.all([f.history.save('First'), f.history.save('Second')]);
    const versions = await f.history.list();
    expect(versions.map((v) => v.name).sort()).toEqual(['First', 'Second']);
    await expect(
      f.history.restore(versions[0]!.id, other.options),
    ).rejects.toThrow();
    await expect(
      other.history.restore(versions[0]!.id, other.options),
    ).rejects.toThrow();
    expect(await other.history.list()).toEqual([]);
  } finally {
    await Promise.all([f.close(), other.close()]);
  }
});

it('never indexes a failed write or a blank name', async () => {
  const f = await setup();
  try {
    await expect(f.history.save('   ')).rejects.toThrow();
    vi.spyOn(f.lib.values, 'put').mockRejectedValueOnce(
      new Error('Out of space'),
    );
    await expect(f.history.save('Blocked')).rejects.toThrow('Out of space');
    expect(await f.history.list()).toEqual([]);
  } finally {
    await f.close();
  }
});

it('refuses to create a draft from incomplete bytes', async () => {
  const f = await setup();
  try {
    const put = vi.spyOn(f.lib.values, 'put');
    await f.history.save('Draft');
    const [version] = await f.history.list();
    const create = vi.spyOn(f.catalog, 'createWorkspace');
    await f.lib.values.delete(put.mock.calls.at(-1)![0]);
    await expect(f.history.restore(version!.id, f.options)).rejects.toThrow(
      'incomplete',
    );
    expect(create).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});

it('rejects a stale file handle before saving or restoring', async () => {
  const f = await setup();
  await f.close();
  await expect(f.history.save('Too late')).rejects.toThrow();
  await expect(f.history.restore('stale', f.options)).rejects.toThrow();
});
