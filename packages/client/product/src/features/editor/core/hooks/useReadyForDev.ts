import { notify } from '@repo/ui-kit/feedback/notify';
import { useWorkspaceDoc } from '../workspace/WorkspaceDocContext';
import { useOptionalCanvasSession } from '../workspace/CanvasSessionContext';
import { useWorkspaceViewIdentity } from '../workspace/workspaceViewIdentity';
import { eligibleSceneSelectionNodeIds } from '../selection/sceneSelection';
import { readyFrameList, readyFrameText } from '../operations/readyForDev';
import { selectAndFrameNodes } from '../operations/viewport/selectAndFrameNodes';
import {
  useCanvasPorts,
  useCanvasSceneStore,
  useCanvasSelectionStore,
} from './useCanvasState';
import { useEditorTabsOwner } from './useEditorTabs';

export function useReadyForDev() {
  const doc = useWorkspaceDoc();
  const { ownerId } = useEditorTabsOwner();
  const { key } = useWorkspaceViewIdentity();
  const canvas = useOptionalCanvasSession();
  const ports = useCanvasPorts();
  const graph = useCanvasSceneStore((s) => s.graph);
  const selection = useCanvasSelectionStore((s) => s.selection);
  const ids = eligibleSceneSelectionNodeIds(selection);
  const selected = ids?.size === 1 ? graph?.getNode([...ids][0]) : null;
  const frameId = selected?.type === 'frame' ? selected.id : null;
  const list = readyFrameList(doc, ownerId, key);
  const frames = list.read();
  const ready = frames.some(({ id }) => id === frameId);

  function toggle() {
    if (!frameId || (canvas && !canvas.binding.isCurrent())) return;
    if (list.setReady(frameId, !ready))
      notify(
        ready ? 'Removed from your ready list' : 'Marked ready on this device',
      );
    else
      notify('Could not update the ready list on this device', {
        severity: 'error',
      });
  }

  function jump(id: string) {
    if (canvas && !canvas.binding.isCurrent()) return;
    if (
      !list.read().some((frame) => frame.id === id) ||
      !selectAndFrameNodes(doc, [id], ports, canvas)
    )
      notify('Could not find this frame', { severity: 'error' });
  }

  async function copy() {
    if (canvas && !canvas.binding.isCurrent()) return;
    const current = list.read();
    if (!current.length) return notify('No ready frames left in this file');
    try {
      await navigator.clipboard.writeText(readyFrameText(current));
      notify('Ready list copied');
    } catch {
      notify('Could not copy the ready list', { severity: 'error' });
    }
  }

  return {
    state: { frames, ready },
    actions: { toggle, jump, copy },
    meta: { canMark: frameId !== null },
  };
}
