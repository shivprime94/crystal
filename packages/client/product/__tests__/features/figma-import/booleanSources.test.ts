import { describe, expect, it } from 'vitest';
import { getVisibleContentBounds } from '@repo/engine/scene';
import { nodeWorldAffine } from '@repo/engine/geometry';
import { validateSourceIR } from '@repo/engine/import';
import { WorkspaceTesting } from '@repo/workspace/testing';
import { finalizeSourceImport } from '@repo/workspace/operations';
import { buildComponentLibrary } from '@/features/figma-import/convertNode';
import { convertFigmaTreeToSourceIR } from '@/features/figma-import/convertToSourceIR';
import { treeNode } from './_fixtures';

const at = (x: number, y: number) => ({
  m00: 1,
  m01: 0,
  m02: x,
  m10: 0,
  m11: 1,
  m12: y,
});
const triangle = {
  vertices: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 0, y: 100 },
  ],
  segments: [
    { start: 0, end: 1 },
    { start: 1, end: 2 },
    { start: 2, end: 0 },
  ],
};
type Layer = ReturnType<typeof treeNode>;
const cutout = (children: Layer[]) =>
  treeNode(
    'BOOLEAN_OPERATION',
    'Cutout',
    {
      transform: at(20, 30),
      booleanOperation: 'SUBTRACT',
      vectorData: triangle,
      fillPaints: [{ type: 'SOLID', color: { r: 1, g: 0, b: 0, a: 1 } }],
    },
    children,
  );
function convert(...layers: Layer[]) {
  const pages = [treeNode('CANVAS', 'Icons', {}, layers)];
  return convertFigmaTreeToSourceIR(
    pages,
    [],
    new Map(),
    buildComponentLibrary(pages),
  );
}

describe('Figma Boolean sources', () => {
  it('keeps the result intact and its original operands editable outside the artwork', async () => {
    const frame = (operands: Layer[]) =>
      treeNode(
        'FRAME',
        'Badge',
        {
          transform: { ...at(150, 50), m00: 0, m01: -1, m10: -1, m11: 0 },
          size: { x: 200, y: 200 },
        },
        [cutout(operands)],
      );
    const plain = convert(frame([]));
    const withSources = convert(
      frame([
        treeNode('RECTANGLE', 'Plate', {
          cornerRadius: 5,
          exportSettings: [{ imageType: 'SVG' }],
        }),
        treeNode('VECTOR', 'Notch', {
          vectorData: triangle,
          transform: at(-240, 0),
        }),
      ]),
    );
    expect(validateSourceIR(withSources)).toEqual({ ok: true });
    const [parent, result, group, plate, notch] = [
      'Badge',
      'Cutout',
      'Cutout · Subtract sources',
      'Plate',
      'Notch',
    ].map((name) => withSources.pages[0]!.nodes.find((n) => n.name === name)!);
    expect(result!.components).toEqual(plain.pages[0]!.nodes[1]!.components);
    expect(result!.parentId).toBe(parent!.id);
    expect(group).toMatchObject({
      type: 'group',
      parentId: null,
      components: { appearance: { visible: false, locked: false } },
    });
    expect(withSources.pages[0]!.rootIds).toEqual([parent!.id, group!.id]);
    expect(plate).toMatchObject({ type: 'rect', parentId: group!.id });
    expect(plate!.components.exportSettings).toBeUndefined();
    expect(notch).toMatchObject({ type: 'path', parentId: group!.id });
    expect(notch!.components.path?.subPaths[0]?.vertices).toHaveLength(3);
    expect(withSources.warnings).toContainEqual(
      expect.objectContaining({
        nodeId: result!.id,
        feature: 'Boolean operation',
        reason: expect.stringMatching(/hidden.*sources.*independent/i),
      }),
    );

    const doc = await WorkspaceTesting.open({
      workspaceId: crypto.randomUUID(),
    });
    try {
      await finalizeSourceImport(doc, withSources, {
        label: 'Import Figma file',
      });
      const graph = doc.getPages()[0]!.sceneGraph;
      expect(nodeWorldAffine(graph, group!.id)).toEqual(
        nodeWorldAffine(graph, result!.id),
      );
      expect(getVisibleContentBounds(graph)).toEqual({
        x: -50,
        y: -150,
        width: 200,
        height: 200,
      });
      expect(graph.getNode(notch!.id)?.components.transform.x).toBe(-240);
    } finally {
      await doc.destroy();
    }
  });

  it('keeps nested operations in a single source tree and ignores repeated instance copies', () => {
    const guid = { sessionID: 1, localID: 11 };
    const component = treeNode('COMPONENT', 'Badge', { guid }, [
      cutout([
        treeNode('ELLIPSE', 'Dot'),
        cutout([treeNode('RECTANGLE', 'Inset')]),
      ]),
    ]);
    const instance = () =>
      treeNode('INSTANCE', 'Instance', { componentID: guid });
    const ir = convert(component, instance(), instance());
    const nodes = ir.pages[0]!.nodes;
    expect(nodes.filter((n) => n.type === 'path')).toHaveLength(3);
    expect(nodes.filter((n) => n.type === 'group')).toHaveLength(2);
    expect(nodes.filter((n) => n.name === 'Inset')).toHaveLength(1);
    expect(validateSourceIR(ir)).toEqual({ ok: true });
  });

  it.each([
    treeNode('SLICE', 'Unexpected slice'),
    treeNode('RECTANGLE', 'Broken', { opacity: NaN }),
    treeNode('VECTOR', 'Missing geometry'),
    treeNode('VECTOR', 'Damaged vertices', {
      vectorData: {
        ...triangle,
        vertices: [{ x: NaN, y: 0 }, ...triangle.vertices.slice(1)],
      },
    }),
  ])('keeps only the flattened result when $node.name is unsafe', (operand) => {
    const ir = convert(cutout([operand]));
    expect(ir.pages[0]!.nodes.map((n) => n.name)).toEqual(['Cutout']);
    expect(ir.warnings).toContainEqual(
      expect.objectContaining({
        feature: 'Boolean operation',
        reason: expect.stringMatching(/static path/i),
      }),
    );
    expect(validateSourceIR(ir)).toEqual({ ok: true });
  });

  it('limits deeply nested sources without interrupting the rest of the page', () => {
    let nested = treeNode('RECTANGLE', 'Deep shape');
    for (let i = 0; i < 70; i++) nested = cutout([nested]);
    const ir = convert(nested, treeNode('ELLIPSE', 'Sibling'));
    expect(ir.pages[0]!.nodes.map((n) => n.name)).toEqual([
      'Cutout',
      'Sibling',
    ]);
    expect(ir.warnings).toHaveLength(1);
    expect(validateSourceIR(ir)).toEqual({ ok: true });
  });
});
