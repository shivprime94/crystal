import {
  nodeWorldAffine,
  transformComponentFromAffine,
} from '@repo/engine/geometry';
import { SOURCE_IMPORT_LIMITS, validateSourceIR } from '@repo/engine/import';
import type { BaseNode } from '@repo/engine/nodes';
import { validateNativeSceneComponents } from '@repo/engine/serialization';
import type { FigmaTreeNode } from './buildTree';
import type { ConvertResult } from './convertNode';
import { hasImageFill } from './convertPaint';
import { createWarningCollector, type PushWarning } from './importWarnings';

const shapes = new Set([
  'RECTANGLE',
  'ROUNDED_RECTANGLE',
  'ELLIPSE',
  'LINE',
  'VECTOR',
  'STAR',
  'REGULAR_POLYGON',
]);

function sourceName(node: FigmaTreeNode['node']) {
  const operation =
    typeof node.booleanOperation === 'string'
      ? node.booleanOperation.toLowerCase()
      : 'boolean';
  const label = operation.charAt(0).toUpperCase() + operation.slice(1);
  return node.name && node.name !== label
    ? `${node.name} · ${label} sources`
    : `${label} sources`;
}

function sourceTree(tree: FigmaTreeNode, budget: number) {
  let count = 0;
  function visit(
    { type, node, children }: FigmaTreeNode,
    depth: number,
  ): FigmaTreeNode | null {
    if (++count > budget || depth > 64 || node.mask === true) return null;
    if (type === 'BOOLEAN_OPERATION' || type === 'GROUP') {
      if (!children.length) return null;
      const operands: FigmaTreeNode[] = [];
      for (const child of children) {
        const operand = visit(child, depth + 1);
        if (!operand) return null;
        operands.push(operand);
      }
      return {
        type: 'GROUP',
        node: {
          name: type === 'BOOLEAN_OPERATION' ? sourceName(node) : node.name,
          size: node.size,
          transform: node.transform,
          visible: depth > 0 && node.visible !== false,
        },
        children: operands,
      };
    }
    if (
      !shapes.has(type) ||
      children.length ||
      hasImageFill(node.fillPaints) ||
      hasImageFill(node.backgroundPaints)
    )
      return null;
    return {
      type,
      node: {
        ...node,
        exportSettings: undefined,
        componentPropDefs: undefined,
        componentPropAssignments: undefined,
        componentPropRefs: undefined,
      },
      children: [],
    };
  }
  const group = visit(tree, 0);
  return { group, count };
}

export function recoverBooleanSources(
  sources: ReadonlyMap<BaseNode, FigmaTreeNode>,
  page: ConvertResult,
  convert: (tree: FigmaTreeNode, push: PushWarning) => ConvertResult,
  push: PushWarning,
) {
  if (!sources.size) return;
  const nodes = new Map(page.nodes.map((node) => [node.id, node]));
  const graph = { getNode: (id: string) => nodes.get(id) };
  for (const [result, tree] of sources) {
    const fallback = () =>
      push(
        'Boolean operation',
        `“${result.name}” became a static path. The source shapes could not be recovered safely.`,
        result.id,
      );
    const { group, count } = sourceTree(
      tree,
      SOURCE_IMPORT_LIMITS.maxNodesPerPage - page.nodes.length,
    );
    const transform = transformComponentFromAffine(
      result.components.transform,
      nodeWorldAffine(graph, result.id),
    );
    if (!group || !transform) {
      fallback();
      continue;
    }
    const report = createWarningCollector();
    let source: ConvertResult;
    try {
      source = convert(group, report.push);
      for (const node of source.nodes)
        validateNativeSceneComponents(node.components, node.name);
    } catch {
      fallback();
      continue;
    }
    const root = source.nodes.at(-1);
    if (
      !root ||
      root.type !== 'group' ||
      source.nodes.length !== count ||
      source.nodes.some((node) => node.components.path?.subPaths.length === 0)
    ) {
      fallback();
      continue;
    }
    root.components.transform = transform;
    const validation = validateSourceIR({
      pages: [
        {
          meta: { name: root.name },
          nodes: [...source.nodes].reverse(),
          rootIds: source.rootIds,
          imageNodeAssets: new Map(),
        },
      ],
      assets: new Map(),
      warnings: report.warnings,
    });
    if (!validation.ok) {
      fallback();
      continue;
    }
    for (const child of source.nodes) page.nodes.push(child);
    page.rootIds.push(root.id);
    for (const warning of report.warnings)
      push(warning.feature, warning.reason, warning.nodeId);
    push(
      'Boolean operation',
      `“${result.name}” became a static path. Show the hidden “${root.name}” group in Layers to edit the shapes independently. Changes won’t update the path.`,
      result.id,
    );
  }
}
