import {
  getLocalWorkspaceCatalogBinding,
  workspaceRefKey,
  type WorkspaceDoc,
  type WorkspaceId,
} from '@repo/workspace';
import {
  catalogHoldsDocument,
  collectCatalogWorkspaces,
  type WorkspaceCatalogContextValue,
} from '@/features/workspace-catalog';
import type { WorkspaceDocumentService } from '@/features/workspace-runtime/types';
import { getWorkspaceDocumentRef } from '@/features/workspace-runtime/workspaceDocumentReferences';
import type { CanvasStateBinding } from '../engine/canvasStateBinding';
import { assertWorkspaceCanEdit } from '../workspace/workspaceEditAuthority';
import { insertLocalComponent } from '../operations/component-nodes/insertLocalComponent';
import {
  listDocumentComponents,
  type DocumentComponentEntry,
} from './documentComponents';

export function localComponentLibrary(
  binding: CanvasStateBinding,
  context: WorkspaceCatalogContextValue,
  documents: WorkspaceDocumentService,
) {
  const target = binding.document;
  const ref = getWorkspaceDocumentRef(target);
  const { catalog, identity, origin } = context;
  const local = getLocalWorkspaceCatalogBinding(catalog);
  if (
    context.hosted ||
    ref?.origin.kind !== 'local' ||
    ref.workspaceId !== target.id ||
    !local?.origin ||
    !catalogHoldsDocument(local.origin, ref) ||
    !catalogHoldsDocument(origin, ref)
  )
    return null;

  const assertCurrent = () => {
    if (
      !binding.isCurrent() ||
      target.ydoc.isDestroyed ||
      getWorkspaceDocumentRef(target) !== ref
    )
      throw new Error('The destination file changed.');
    binding.signal.throwIfAborted();
    documents.lifetime?.throwIfAborted();
    assertWorkspaceCanEdit(target);
  };
  async function files() {
    assertCurrent();
    const available = await collectCatalogWorkspaces(catalog, identity.userId);
    assertCurrent();
    return available.filter((file) => file.id !== target.id);
  }
  async function read<T>(
    id: WorkspaceId,
    signal: AbortSignal,
    action: (doc: WorkspaceDoc) => T | Promise<T>,
  ) {
    if (!(await files()).some((file) => file.id === id))
      throw new Error('This file is unavailable.');
    const reference = { ...ref!, workspaceId: id };
    signal.throwIfAborted();
    await documents.assertCanExport(reference);
    const source = await documents.open(reference, signal);
    try {
      signal.throwIfAborted();
      assertCurrent();
      return await action(source.doc);
    } finally {
      await source.close();
    }
  }
  return {
    key: workspaceRefKey(ref),
    files,
    list: (id: WorkspaceId, signal: AbortSignal) =>
      read(id, signal, listDocumentComponents),
    insert(id: WorkspaceId, entry: DocumentComponentEntry) {
      const page = binding.getPage();
      return read(id, binding.signal, (doc) =>
        insertLocalComponent(doc, entry, binding, () => {
          assertCurrent();
          if (binding.getPage().id !== page.id)
            throw new Error('The destination page changed.');
        }),
      );
    },
  };
}

export type LocalComponentLibrary = NonNullable<
  ReturnType<typeof localComponentLibrary>
>;
