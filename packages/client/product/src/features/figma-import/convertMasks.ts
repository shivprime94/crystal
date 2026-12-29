import type { FigmaTreeNode } from './buildTree';
import type { PushWarning } from './importWarnings';
import type { FigmaNodeChange } from './parseFigFile';

const identity = { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 };

function canClip({ node, type, children }: FigmaTreeNode) {
  const matrix = node.transform ?? identity;
  if (
    (type !== 'RECTANGLE' && type !== 'ROUNDED_RECTANGLE') ||
    children.length ||
    !node.size ||
    !Number.isFinite(node.size.x) ||
    !Number.isFinite(node.size.y) ||
    !(node.size.x > 0 && node.size.y > 0) ||
    node.visible === false ||
    (node.opacity ?? 1) !== 1 ||
    (node.maskType !== undefined &&
      node.maskType !== 'ALPHA' &&
      node.maskType !== 'OUTLINE') ||
    matrix.m00 !== 1 ||
    matrix.m11 !== 1 ||
    matrix.m01 !== 0 ||
    matrix.m10 !== 0 ||
    !Number.isFinite(matrix.m02) ||
    !Number.isFinite(matrix.m12) ||
    node.effects?.some((effect) => effect.visible !== false) ||
    node.strokePaints?.some((paint) => paint.visible !== false)
  )
    return false;
  const paints = node.fillPaints?.filter((paint) => paint.visible !== false);
  const paint = paints?.[0];
  if (paints?.length !== 1 || paint?.type !== 'SOLID' || !paint.color)
    return false;
  const alpha = (paint.opacity ?? 1) * paint.color.a;
  return node.maskType === 'OUTLINE' ||
    (node.maskType === undefined && node.maskIsOutline)
    ? alpha > 0
    : alpha === 1;
}

function insideClip(
  child: FigmaTreeNode,
  mask: FigmaNodeChange,
): FigmaTreeNode {
  const matrix = child.node.transform ?? identity;
  const origin = mask.transform ?? identity;
  return {
    ...child,
    node: {
      ...child.node,
      transform: {
        ...matrix,
        m02: matrix.m02 - origin.m02,
        m12: matrix.m12 - origin.m12,
      },
    },
  };
}

export function convertMasks(
  siblings: readonly FigmaTreeNode[],
  parent: FigmaNodeChange | undefined,
  push: PushWarning,
): readonly FigmaTreeNode[] {
  if (!siblings.some((sibling) => sibling.node.mask)) return siblings;
  const layout = parent?.layoutMode ?? parent?.stackMode ?? 'NONE';
  const result: FigmaTreeNode[] = [];
  for (let i = 0; i < siblings.length; i++) {
    const layer = siblings[i]!;
    const { node } = layer;
    if (!node.mask) {
      result.push(layer);
      continue;
    }
    let end = i + 1;
    while (end < siblings.length && !siblings[end]!.node.mask) end++;
    const content = siblings.slice(i + 1, end);
    const name = node.name ?? layer.type;
    if (
      layout !== 'NONE' ||
      !content.length ||
      !canClip(layer) ||
      content.some((child) =>
        ['SECTION', 'SLICE', 'COMPONENT_SET'].includes(child.type),
      )
    ) {
      push(
        'Mask',
        `The mask “${name}” could not be applied. Its layers were imported separately.`,
      );
      result.push(layer);
      continue;
    }
    result.push({
      type: 'FRAME',
      node: {
        ...node,
        type: 'FRAME',
        mask: false,
        frameMaskDisabled: false,
        fillPaints: [],
        backgroundPaints: [],
        strokePaints: [],
        blendMode: 'PASS_THROUGH',
        opacity: 1,
      },
      children: content.map((child) => insideClip(child, node)),
    });
    const rounded = node.cornerRadius || node.rectangleCornerRadiiIndependent;
    push(
      'Mask',
      `The mask “${name}” became a clipping frame.` +
        (rounded ? ' SVG export can square the clipped corners.' : ''),
    );
    i = end - 1;
  }
  return result;
}
