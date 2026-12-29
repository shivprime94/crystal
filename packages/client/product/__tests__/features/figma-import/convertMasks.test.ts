import { describe, expect, it } from 'vitest';
import { convertFigmaTree } from '@/features/figma-import/convertNode';
import { createWarningCollector } from '@/features/figma-import/importWarnings';
import type { FigmaNodeChange } from '@/features/figma-import/parseFigFile';
import { treeNode } from './_fixtures';

const at = (x: number, y: number) => ({
  m00: 1,
  m01: 0,
  m02: x,
  m10: 0,
  m11: 1,
  m12: y,
});
const mask = (extra: Partial<FigmaNodeChange> = {}) =>
  treeNode('RECTANGLE', 'Window', {
    transform: at(24, 40),
    size: { x: 100, y: 80 },
    mask: true,
    fillPaints: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }],
    ...extra,
  });
const artwork = () =>
  treeNode('RECTANGLE', 'Artwork', { transform: at(20, 33) });
const read = (layers: ReturnType<typeof mask>[]) => {
  const { push, warnings } = createWarningCollector();
  const { nodes } = convertFigmaTree(layers, [], new Map(), new Map(), push);
  const get = (name: string) => nodes.find((n) => n.name === name)!;
  return { get, warnings };
};

describe('Figma mask import', () => {
  it('clips siblings up to the next mask and leaves input geometry untouched', () => {
    const art = artwork();
    const { get, warnings } = read([
      treeNode('RECTANGLE', 'Background'),
      mask(),
      art,
      treeNode('TEXT', 'Label', { transform: at(30, 60) }),
      mask({ name: 'Second', maskType: 'OUTLINE', cornerRadius: 10 }),
      treeNode('ELLIPSE', 'Badge'),
    ]);
    const window = get('Window');
    expect(window.type).toBe('frame');
    expect(window.components.children?.clipContent).toBe(true);
    expect(window.components.fills?.fills).toEqual([]);
    expect(get('Background').parentId).toBeNull();
    expect(get('Artwork').parentId).toBe(window.id);
    expect(get('Artwork').components.transform).toMatchObject({ x: -4, y: -7 });
    expect(art.node.transform).toEqual(at(20, 33));
    expect(get('Label').parentId).toBe(window.id);
    expect(get('Second').parentId).toBeNull();
    expect(get('Badge').parentId).toBe(get('Second').id);
    expect(warnings.filter((w) => w.feature === 'Mask')).toHaveLength(2);
    expect(warnings).toContainEqual(
      expect.objectContaining({ reason: expect.stringContaining('SVG export') }),
    );
  });

  it('keeps a nested mask inside its original group', () => {
    const { get } = read([
      treeNode('GROUP', 'Group', { transform: at(40, 20) }, [
        mask(),
        artwork(),
      ]),
      treeNode('RECTANGLE', 'Outside'),
    ]);
    expect(get('Window').parentId).toBe(get('Group').id);
    expect(get('Artwork').parentId).toBe(get('Window').id);
    expect(get('Outside').parentId).toBeNull();
  });

  it('keeps auto-layout children in their original flow', () => {
    const { get, warnings } = read([
      treeNode('FRAME', 'Row', { layoutMode: 'HORIZONTAL' }, [
        mask(),
        artwork(),
      ]),
    ]);
    expect(get('Window').type).toBe('rect');
    expect(get('Artwork').parentId).toBe(get('Row').id);
    expect(warnings).toContainEqual(
      expect.objectContaining({ feature: 'Mask' }),
    );
  });

  it.each([
    { maskType: 'LUMINANCE' },
    { opacity: 0.4 },
    { transform: { ...at(20, 0), m01: 0.6, m11: 0.8 } },
    { strokePaints: [{ type: 'SOLID' }] },
    {
      fillPaints: [
        { type: 'SOLID', opacity: 0.25, color: { r: 0, g: 0, b: 0, a: 1 } },
      ],
    },
  ])('does not approximate unsupported mask %o with a hard clip', (extra) => {
    const { get, warnings } = read([mask(extra), artwork()]);
    expect(get('Window').type).toBe('rect');
    expect(get('Artwork').parentId).toBeNull();
    expect(warnings).toContainEqual(
      expect.objectContaining({ feature: 'Mask' }),
    );
  });
});
