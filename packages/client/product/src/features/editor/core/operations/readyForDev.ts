import type { WorkspaceDoc } from '@repo/workspace';
import { editorStorage, EDITOR_STORAGE_KEYS } from '../storage/editorStorage';

export interface ReadyFrame {
  id: string;
  name: string;
  page: string;
}

export function readyFrameList(
  doc: WorkspaceDoc,
  owner: string,
  documentKey: string,
) {
  const key = `${EDITOR_STORAGE_KEYS.readyForDev}:${JSON.stringify([owner, documentKey])}`;

  function readIds(): string[] | null {
    const value = editorStorage.get<unknown>(key, []);
    return Array.isArray(value) && value.every((id) => typeof id === 'string')
      ? [...new Set<string>(value)]
      : null;
  }

  function resolve(ids: readonly string[]) {
    if (!ids.length) return [];
    const pageIds = doc.createNodePageLookup();
    const pages = new Map(doc.getUserPages().map((page) => [page.id, page]));
    const frames: ReadyFrame[] = [];
    for (const id of ids) {
      const owners = pageIds(id);
      const page = owners.length === 1 ? pages.get(owners[0]) : undefined;
      const frame = page?.sceneGraph.getNode(id);
      if (page && frame?.type === 'frame')
        frames.push({ id, name: frame.name, page: page.name });
    }
    return frames;
  }

  function read() {
    return resolve(readIds() ?? []);
  }

  function setReady(id: string, ready: boolean) {
    const ids = readIds();
    if (!ids || !resolve([id]).length) return false;
    const updated = new Set(ids);
    if (ready) updated.add(id);
    else updated.delete(id);
    if (updated.size) editorStorage.set(key, [...updated]);
    else editorStorage.remove(key);
    const saved = readIds();
    return saved !== null && saved.includes(id) === ready;
  }

  return { read, setReady };
}

export function readyFrameText(frames: readonly ReadyFrame[]) {
  const line = (name: string) => name.replace(/\s+/g, ' ').trim();
  return [
    'Ready for dev',
    ...frames.map(({ name, page }) => `• ${line(page)} / ${line(name)}`),
  ].join('\n');
}
