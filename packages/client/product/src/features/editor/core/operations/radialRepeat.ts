import { mapAffinePoint, rotationAffine } from '@repo/engine/geometry';
import { flowContainerOf } from '@repo/engine/layout';
import type { BaseNode } from '@repo/engine/nodes';
import { prepareDuplicateForest } from '@repo/engine/operations';
import {
  isLockedOnCanvas,
  nodeSceneTargets,
  type SceneGraphLike,
} from '@repo/engine/scene';
import { bindingTargetKey } from '@repo/engine/tokens';
import { materializeSceneGeometry } from '@repo/renderer';
import { getCurrentDoc } from '../engine/currentDoc';
import { eligibleSceneSelectionNodeIds } from '../selection/sceneSelection';
import { isSceneSelectionEditable } from '../selection/selectionEditDecision';
import { submitWorkspaceAction } from '../workspace/workspaceActions';
import type { CanvasSession } from '../workspace/canvasSession';
import { readCanvasSelectionOperation } from './interactive/canvasSelectionOperation';
import { planDuplicatePlacement } from './duplicatePlacement';
import { growSectionsToHold } from './growSectionsToHold';

export const REPEAT_LIMITS = {
  minCount: 2,
  maxCount: 64,
  minRadius: 1,
  maxRadius: 100000,
} as const;

export interface RadialRepeatOptions {
  count: number;
  radius: number;
  rotate: boolean;
}

export function radialPlacements({
  count,
  radius,
  rotate,
}: RadialRepeatOptions) {
  if (
    !Number.isInteger(count) ||
    count < REPEAT_LIMITS.minCount ||
    count > REPEAT_LIMITS.maxCount ||
    !Number.isFinite(radius) ||
    radius < REPEAT_LIMITS.minRadius ||
    radius > REPEAT_LIMITS.maxRadius
  )
    return [];
  return Array.from({ length: count }, (_, index) => {
    const degrees = (360 * index) / count;
    const { x, y } = mapAffinePoint(rotationAffine(degrees), {
      x: 0,
      y: -radius,
    });
    return { offset: { x, y: y + radius }, turn: rotate ? degrees : 0 };
  });
}

export function canRadialRepeat(graph: SceneGraphLike, node: BaseNode) {
  if (
    !['rect', 'ellipse', 'star', 'polygon', 'path', 'line', 'arrow'].includes(
      node.type,
    ) ||
    !node.components.appearance.visible ||
    isLockedOnCanvas(graph, node.id)
  )
    return false;
  const parent = node.parentId ? graph.getNode(node.parentId) : null;
  if (node.parentId && !parent) return false;
  if (flowContainerOf(node, parent)) return false;
  const sources = node.components.valueSources?.sources;
  return (
    !sources ||
    !(['x', 'y', 'rotation'] as const).some(
      (field) => sources[bindingTargetKey({ kind: 'transform', field })],
    )
  );
}

export async function radialRepeat(
  id: string,
  options: RadialRepeatOptions,
  canvas?: CanvasSession,
): Promise<boolean> {
  const source = readCanvasSelectionOperation(canvas);
  const graph = source?.graph;
  const doc = source?.context?.doc ?? getCurrentDoc();
  const placements = radialPlacements(options);
  if (
    !source ||
    !graph ||
    !doc ||
    !placements.length ||
    !isSceneSelectionEditable(source.selection, source.context)
  )
    return false;

  return submitWorkspaceAction(
    doc,
    'Radial repeat',
    () => {
      const current = readCanvasSelectionOperation(canvas);
      const node = graph.getNode(id);
      if (
        current?.graph !== graph ||
        (current.context?.doc ?? getCurrentDoc()) !== doc ||
        !node ||
        !canRadialRepeat(graph, node) ||
        !isSceneSelectionEditable(current.selection, current.context)
      )
        return false;
      const ids = eligibleSceneSelectionNodeIds(current.selection);
      if (ids?.size !== 1 || !ids.has(id)) return false;

      const copies: string[] = [];
      for (const { offset, turn } of placements.slice(1).reverse()) {
        const result = prepareDuplicateForest(graph, [id]);
        if (!result.ok) throw new Error('Could not prepare a radial copy');
        const placement = planDuplicatePlacement(
          graph,
          result.prepared,
          offset,
          new Map([[id, turn]]),
        );
        const written = result.prepared.materialize(graph, placement);
        if (!written.ok) throw new Error('Could not place a radial copy');
        copies.unshift(...written.rootIds);
      }
      growSectionsToHold(graph, copies);
      materializeSceneGeometry(graph, copies);
      current.setSelection(nodeSceneTargets([id, ...copies]));
      return true;
    },
    source.context?.captureSelection,
  );
}
