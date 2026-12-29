import { screenToWorld } from '@repo/engine/geometry';
import type { NodeId } from '@repo/engine/nodes';
import { deepCloneForest } from '@repo/engine/scene';
import type { WorkspaceDoc } from '@repo/workspace';
import { insertNodeForest } from '@repo/workspace/operations';
import { collectClipboardDefinitions } from '../../clipboard/collectClipboardDefinitions';
import { prepareComponentTransfer } from '../../clipboard/createWorkspaceClipboardTransfer';
import type { DocumentComponentEntry } from '../../components/documentComponents';
import type { CanvasStateBinding } from '../../engine/canvasStateBinding';
import { getCanvasVisibleRect } from '../../stores/canvasViewportSize';
import { runWorkspaceAction } from '../../workspace/workspaceActions';
import { createInstanceSync } from './createInstance';

function cloneDefinitions(source: WorkspaceDoc, entry: DocumentComponentEntry) {
  const { pageId, componentSetId, defaultVariantId } = entry;
  const { members, visitedIds } = collectClipboardDefinitions(
    source,
    pageId,
    [{ kind: 'variant', componentSetId, variantId: defaultVariantId }],
    new Map(),
  );
  const byId = new Map(members.map((member) => [member.node.id, member]));
  const main = byId.get(componentSetId);
  if (
    main?.pageId !== pageId ||
    main.node.components.componentSet?.defaultVariantId !== defaultVariantId ||
    byId.size !== members.length ||
    [...visitedIds].some((id) => !byId.get(id)?.node.components.componentSet)
  )
    throw new Error('Missing or ambiguous component definition');
  for (const { node } of members) {
    const { componentSet, instance } = node.components;
    const variantId = componentSet?.defaultVariantId ?? instance?.variantId;
    if (variantId !== undefined) {
      const variant = byId.get(variantId)?.node;
      if (
        !variant?.components.componentVariant ||
        variant.parentId !== (instance?.componentSetId ?? node.id)
      )
        throw new Error('Missing component variant');
    }
  }
  const roots = members.filter(
    ({ node }) => !node.parentId || !byId.has(node.parentId),
  );
  if (roots[0]?.node.id !== componentSetId)
    throw new Error('Unsupported nested definition');
  return deepCloneForest(
    {
      getNode: (id) => byId.get(id)?.node,
      getDescendants: (id) =>
        source.getPage(byId.get(id)!.pageId)!.sceneGraph.getDescendants(id),
    },
    roots.map(({ node }) => node.id),
    'independent',
  );
}

export async function insertLocalComponent(
  source: WorkspaceDoc,
  entry: DocumentComponentEntry,
  binding: CanvasStateBinding,
  assertCurrent: () => void,
) {
  const { document: doc, state } = binding;
  const { nodes, stageResources } = await prepareComponentTransfer(
    source,
    doc,
    cloneDefinitions(source, entry),
  );
  assertCurrent();
  const set = nodes[0]!;
  const variant = nodes.find(
    (node) => node.id === set.components.componentSet!.defaultVariantId,
  )!;
  const visible = getCanvasVisibleRect(state.viewportSize);
  if (!visible.width || !visible.height) throw new Error('No visible canvas');
  const center = screenToWorld(
    visible.x + visible.width / 2,
    visible.y + visible.height / 2,
    state.viewport.getState(),
  );
  const { width, height } = variant.components.transform;
  if (!doc.getLibraryPage())
    doc.writeOutsideHistory(() => doc.ensureLibraryPage());
  const library = doc.getLibraryPage()!;
  return runWorkspaceAction(doc, 'Insert local component', (mutation) => {
    assertCurrent();
    stageResources();
    const scene = mutation.scene(library.id);
    insertNodeForest(scene, nodes);
    if (nodes.some((node) => !scene.getNode(node.id)))
      throw new Error('Incomplete component copy');
    const result = createInstanceSync(
      {
        componentSetId: set.id as NodeId,
        position: { x: center.x - width / 2, y: center.y - height / 2 },
      },
      {
        graph: binding.getGraph(),
        sourceGraph: library.sceneGraph,
        selection: state.selection.getState(),
      },
    );
    if (!result.ok || !result.data)
      throw new Error(
        result.error?.message ?? 'Could not insert the component',
      );
    return result.data.instanceId;
  });
}
