import { isLockedOnCanvas } from '@repo/engine/scene';
import { notify } from '@repo/ui-kit/feedback/notify';
import { findScenePage } from '../engine/scenePage';
import { editorStorage, EDITOR_STORAGE_KEYS } from '../storage/editorStorage';
import { useOptionalCanvasSession } from '../workspace/CanvasSessionContext';
import { useWorkspaceDoc } from '../workspace/WorkspaceDocContext';
import { isWorkspaceEditable } from '../workspace/workspaceEditAuthority';
import { useWorkspaceViewIdentity } from '../workspace/workspaceViewIdentity';
import { useOptionalEditorTabsOwner } from './useEditorTabs';
import { useSceneGraph } from './useSelectedScene';
import { useWorkspaceEditable } from './useWorkspaceEditable';

export const MAX_ANNOTATION_LENGTH = 2000;

export function useLayerAnnotation(nodeId: string) {
  const owner = useOptionalEditorTabsOwner()?.ownerId;
  const doc = useWorkspaceDoc();
  const identity = useWorkspaceViewIdentity();
  const canvas = useOptionalCanvasSession();
  const graph = useSceneGraph();
  const page = findScenePage(doc, graph);
  const editable = useWorkspaceEditable(doc);

  if (
    !owner ||
    !page ||
    !graph ||
    !editable ||
    !graph.getNode(nodeId) ||
    isLockedOnCanvas(graph, nodeId)
  )
    return null;
  const key = `${EDITOR_STORAGE_KEYS.layerAnnotation}:${JSON.stringify([owner, identity.key, page.id, nodeId])}`;

  function read() {
    const value = editorStorage.get<unknown>(key, '');
    return typeof value === 'string' && value.length <= MAX_ANNOTATION_LENGTH
      ? value
      : '';
  }

  function save(previous: string, note: string) {
    if (
      (canvas && !canvas.binding.isCurrent()) ||
      !isWorkspaceEditable(doc) ||
      !graph?.getNode(nodeId) ||
      isLockedOnCanvas(graph, nodeId) ||
      findScenePage(doc, graph) !== page ||
      note.length > MAX_ANNOTATION_LENGTH
    )
      return false;
    if (read() !== previous) {
      notify(
        'This note changed elsewhere. Reopen it to see the latest version.',
        { severity: 'error' },
      );
      return false;
    }
    if (note) editorStorage.set(key, note);
    else editorStorage.remove(key);
    if (read() !== note) {
      notify('Could not save the note on this device.', { severity: 'error' });
      return false;
    }
    return true;
  }

  return { key, read, save };
}
