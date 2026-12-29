import { z } from 'zod';
import {
  getLocalWorkspaceCatalogBinding,
  workspaceRefKey,
  type WorkspaceDoc,
  type WorkspaceCatalog,
} from '@repo/workspace';
import {
  crystalFileName,
  packOpenDocument,
} from '@/features/crystal-file/exportCrystal';
import {
  createWorkspaceFromCrystalFile,
  type CreateCrystalWorkspaceOptions,
} from '@/features/crystal-file/importCrystalFile';
import { getWorkspaceDocumentRef } from '@/features/workspace-runtime/workspaceDocumentReferences';
import { assertWorkspaceCanEdit } from '@/features/editor/core/workspace/workspaceEditAuthority';

const versionName = z.string().trim().min(1).max(256);
const timeline = z
  .array(
    z.object({
      id: z.string().uuid(),
      name: versionName,
      savedAt: z.number().int().nonnegative().max(8.64e15),
      size: z.number().int().positive(),
    }),
  )
  .default([]);

export function localVersionHistory(
  doc: WorkspaceDoc,
  catalog: WorkspaceCatalog,
) {
  const ref = getWorkspaceDocumentRef(doc);
  const local = getLocalWorkspaceCatalogBinding(catalog);
  if (
    ref?.origin.kind !== 'local' ||
    ref.workspaceId !== doc.id ||
    local?.origin?.libraryId !== ref.origin.libraryId ||
    local.origin.accountId !== ref.origin.accountId
  )
    return null;

  const { values } = local;
  const key = 'versions:v1:' + workspaceRefKey(ref);
  const archive = (id: string) => key + ':' + id;
  const assertCurrent = () => {
    if (doc.ydoc.isDestroyed || getWorkspaceDocumentRef(doc) !== ref)
      throw new Error('The file is no longer open.');
    assertWorkspaceCanEdit(doc);
  };

  async function list() {
    assertCurrent();
    const entries = await values.get(key);
    assertCurrent();
    return timeline.parse(entries);
  }

  async function save(input: string) {
    const name = versionName.parse(input);
    assertCurrent();
    const bytes = await packOpenDocument(doc);
    const version = {
      id: crypto.randomUUID(),
      name,
      savedAt: Date.now(),
      size: bytes.byteLength,
    };
    assertCurrent();
    await values.put(archive(version.id), bytes);
    try {
      await values.update(key, (current) => {
        assertCurrent();
        return {
          value: [version, ...timeline.parse(current)],
          result: undefined,
        };
      });
    } catch (error) {
      const entries = timeline.parse(await values.get(key));
      if (entries.some((entry) => entry.id === version.id)) return;
      await values.delete(archive(version.id));
      throw error;
    }
  }

  async function restore(id: string, options: CreateCrystalWorkspaceOptions) {
    if (
      options.catalog !== catalog ||
      options.hosted ||
      options.location.kind !== 'draft'
    )
      throw new Error('Only local drafts can receive a version.');
    const entry = (await list()).find((item) => item.id === id);
    if (!entry) throw new Error('This version is unavailable.');
    const bytes = await values.get(archive(entry.id));
    if (!(bytes instanceof Uint8Array) || bytes.byteLength !== entry.size)
      throw new Error('The saved version is incomplete.');
    return createWorkspaceFromCrystalFile(
      new File([bytes.slice()], crystalFileName(entry.name)),
      {
        ...options,
        assertCurrent() {
          assertCurrent();
          options.assertCurrent?.();
        },
      },
    );
  }

  return { key, list, save, restore };
}

export type LocalVersionHistory = NonNullable<
  ReturnType<typeof localVersionHistory>
>;
