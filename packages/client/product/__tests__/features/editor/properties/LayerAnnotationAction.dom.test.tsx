import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { createTestNode } from '@repo/engine/testing';
import { nodeSceneTargets } from '@repo/engine/scene';
import { notify } from '@repo/ui-kit/feedback/notify';
import { EditorTabsProvider } from '@/features/editor/core/hooks/useEditorTabs';
import { editorStorage } from '@/features/editor/core/storage/editorStorage';
import { attachSceneGraph } from '@/features/editor/core/stores/scene';
import { useSelectionStore } from '@/features/editor/core/stores/selection';
import {
  bindWorkspaceEditAuthority,
  createWorkspaceEditAuthority,
} from '@/features/editor/core/workspace/workspaceEditAuthority';
import { PrimaryPropertiesPanel } from '@/features/editor/templates/primary/PropertiesPanel';
import { renderWithDoc } from '../../../_test-utils';

vi.mock('@repo/ui-kit/feedback/notify', () => ({ notify: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function select(...ids: string[]) {
  useSelectionStore.getState().setSelection(nodeSceneTargets(ids));
}

const view = (ownerId: string) => (
  <EditorTabsProvider ownerId={ownerId} key={ownerId}>
    <PrimaryPropertiesPanel />
  </EditorTabsProvider>
);

async function renderInspector() {
  const authority = createWorkspaceEditAuthority({
    authorizationVersion: 'a',
    capabilities: { canView: true, canEdit: true },
  });
  const result = await renderWithDoc(view('author'), {
    setup(doc) {
      const { sceneGraph } = doc.getPages()[0]!;
      for (const id of ['first', 'second', 'locked']) {
        const node = createTestNode('rect');
        node.id = id;
        node.components.appearance.locked = id === 'locked';
        sceneGraph.addNode(node);
      }
      attachSceneGraph(sceneGraph);
      select('first');
      bindWorkspaceEditAuthority(doc, authority);
    },
  });
  return { ...result, authority };
}

const button = (name: string) => screen.getByRole('button', { name });
const note = () =>
  screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Developer note' });

it('saves, revisits, edits, copies and removes a personal note without changing the document', async () => {
  const { user, doc } = await renderInspector();
  const undo = doc.undo.undoStackLength;
  const clipboard = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);
  await user.click(button('Add developer note'));
  expect(note().hasAttribute('data-replay-private')).toBe(true);
  expect(button('Save').hasAttribute('disabled')).toBe(true);
  await user.type(note(), '  Show on blur  ');
  await user.click(button('Save'));
  act(() => select('second'));
  await user.click(button('Add developer note'));
  expect(note().value).toBe('');
  await user.type(note(), 'unsaved');
  act(() => select('first'));
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(button('Edit developer note'));
  expect(note().value).toBe('Show on blur');
  await user.type(note(), '{End}{Enter}Keep focus');
  await user.click(button('Save'));
  await user.click(button('Edit developer note'));
  await user.click(button('Copy'));
  expect(clipboard).toHaveBeenCalledWith('Show on blur\nKeep focus');
  await user.click(button('Remove'));
  await user.click(button('Remove note'));
  await user.click(button('Add developer note'));
  expect(note().value).toBe('');
  expect(doc.undo.undoStackLength).toBe(undo);
});

it('isolates owners, only allows a single unlocked layer and closes if edit access ends', async () => {
  const { user, rerender, authority } = await renderInspector();
  await user.click(button('Add developer note'));
  await user.type(note(), 'Personal');
  await user.click(button('Save'));
  rerender(view('other'));
  await user.click(button('Add developer note'));
  expect(note().value).toBe('');
  rerender(view('author'));
  expect(button('Edit developer note')).toBeTruthy();
  for (const ids of [['locked'], ['first', 'second']]) {
    act(() => select(...ids));
    expect(screen.queryByRole('button', { name: /developer note/ })).toBeNull();
  }
  act(() => select('first'));
  await user.click(button('Edit developer note'));
  act(() =>
    authority.update({
      authorizationVersion: 'b',
      capabilities: { canView: true, canEdit: false },
    }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('button', { name: /developer note/ })).toBeNull();
});

it('keeps the draft available for manual copying if storage or clipboard is blocked', async () => {
  const { user } = await renderInspector();
  vi.spyOn(editorStorage, 'set').mockImplementation(() => {});
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
    new Error('Denied'),
  );
  await user.click(button('Add developer note'));
  fireEvent.change(note(), { target: { value: 'Keep this note' } });
  await user.click(button('Save'));
  expect(notify).toHaveBeenCalledWith(
    expect.stringContaining('Could not save'),
    { severity: 'error' },
  );
  await user.click(button('Copy'));
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('manually'), {
    severity: 'error',
  });
  expect(note().value).toBe('Keep this note');
});

it('leaves another tab’s newer note intact and keeps the local draft available', async () => {
  const { user } = await renderInspector();
  const writes = vi.spyOn(editorStorage, 'set');
  await user.click(button('Add developer note'));
  fireEvent.change(note(), { target: { value: 'Initial note' } });
  await user.click(button('Save'));
  const [key] = writes.mock.calls.find(
    ([, value]) => value === 'Initial note',
  )!;
  await user.click(button('Edit developer note'));
  fireEvent.change(note(), { target: { value: 'Local draft' } });
  editorStorage.set(key, 'Other tab');
  await user.click(button('Save'));
  expect(notify).toHaveBeenCalledWith(
    expect.stringContaining('changed elsewhere'),
    { severity: 'error' },
  );
  expect(note().value).toBe('Local draft');
  await user.keyboard('{Escape}');
  await user.click(button('Edit developer note'));
  expect(note().value).toBe('Other tab');
});
