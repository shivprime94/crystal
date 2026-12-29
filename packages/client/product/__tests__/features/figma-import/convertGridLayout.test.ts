import { expect, it } from 'vitest';
import {
  canonicalizeFlexState,
  createAuthoredFlexState,
  resolveFlexLayout,
} from '@repo/engine/layout';
import { convertFigmaTree } from '@/features/figma-import/convertNode';
import { createWarningCollector } from '@/features/figma-import/importWarnings';
import { treeNode } from './_fixtures';

function tiles() {
  return Array.from({ length: 5 }, (_, index) =>
    treeNode('RECTANGLE', 'Card ' + index, {
      size: { x: 90, y: 60 },
      transform: {
        m00: 1,
        m01: 0,
        m02: 10 + (index % 3) * 100,
        m10: 0,
        m11: 1,
        m12: 10 + Math.floor(index / 3) * 80,
      },
    }),
  );
}

function importGrid(cells: ReturnType<typeof tiles>, legacy = false) {
  const { push, warnings } = createWarningCollector();
  const grid = treeNode(
    'FRAME',
    'Gallery',
    {
      size: { x: 310, y: 160 },
      ...(legacy ? { stackMode: 'GRID' } : { layoutMode: 'GRID' }),
    },
    cells,
  );
  const { nodes } = convertFigmaTree([grid], [], new Map(), new Map(), push);
  const frame = nodes.find((node) => node.name === 'Gallery')!;
  const children = nodes.filter((n) => n.parentId === frame.id);
  return { frame, children, warnings };
}

it.each([false, true])(
  'reflows regular Grid rows after import (legacy %s)',
  (legacy) => {
    const { frame, children, warnings } = importGrid(tiles(), legacy);
    expect(frame.components.children?.flexLayout).toMatchObject({
      direction: 'horizontal',
      wrap: true,
      distribution: { gap: 10 },
      counterAxis: { gap: 20 },
    });
    expect(warnings).toMatchObject([
      { feature: 'Figma Grid Auto Layout', nodeId: frame.id },
    ]);
    const atWidth = (width: number) => {
      const authored = createAuthoredFlexState(frame, children, {
        surface: 'test',
        revision: 'current',
      })!;
      authored.container.geometry.width = width;
      const canonical = canonicalizeFlexState(authored);
      expect(canonical.diagnostics).toEqual([]);
      const resolved = resolveFlexLayout(canonical.state);
      expect(resolved.diagnostics).toEqual([]);
      return resolved;
    };
    const original = atWidth(310);
    for (const node of children) {
      const { x, y, width, height } = node.components.transform;
      expect(original.items.get(node.id)).toMatchObject({
        x,
        y,
        width,
        height,
      });
    }
    const narrow = atWidth(210);
    expect(narrow.items.get(children[2]!.id)).toMatchObject({ x: 10, y: 90 });
    expect(narrow.items.get(children[4]!.id)).toMatchObject({ x: 10, y: 170 });
    expect(narrow.container.height).toBe(240);
  },
);

it('keeps an irregular or explicitly positioned grid as a snapshot', () => {
  for (const override of [
    { size: { x: 190, y: 60 } },
    { layoutPositioning: 'ABSOLUTE' },
    { visible: false },
  ]) {
    const cells = tiles();
    Object.assign(cells[4]!.node, override);
    const { frame, children, warnings } = importGrid(cells);
    expect(frame.components.children?.flexLayout).toBeNull();
    expect(children[4]!.components.transform).toMatchObject({ x: 110, y: 90 });
    expect(warnings).toMatchObject([{ feature: 'Figma Grid Auto Layout' }]);
  }
});
