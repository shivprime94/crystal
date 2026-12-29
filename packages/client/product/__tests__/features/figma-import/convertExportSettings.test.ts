import { expect, it, vi } from 'vitest';
import { convertExportSettings } from '@/features/figma-import/convertExportSettings';
import { convertFigmaTree } from '@/features/figma-import/convertNode';
import { treeNode } from './_fixtures';

it('imports clean export presets in order and attaches them only to the authored layer', () => {
  const rect = treeNode('RECTANGLE', 'Icon', {
    exportSettings: [
      {
        imageType: 'PNG',
        suffix: '@2x',
        constraint: { type: 'CONTENT_SCALE', value: 2 },
      },
      { imageType: 'JPG' },
      { imageType: 'JPEG' },
      { imageType: 'SVG', suffix: '', contentsOnly: true },
      { imageType: 'PDF' },
      {},
    ],
  });
  const cleanScaleOnly = vi.fn();
  expect(
    convertExportSettings(
      {
        exportSettings: [
          { imageType: 'PNG', constraint: { type: 'CONTENT_SCALE', value: 2 } },
        ],
      },
      cleanScaleOnly,
    ),
  ).toEqual([{ format: 'png', scale: 2, suffix: '' }]);
  expect(cleanScaleOnly).not.toHaveBeenCalled();
  expect(convertExportSettings({})).toEqual([]);
  expect(convertExportSettings({ exportSettings: [] })).toEqual([]);

  const push = vi.fn();
  const { nodes } = convertFigmaTree(
    [rect, treeNode('RECTANGLE', 'Plain')],
    [],
    new Map(),
    new Map(),
    push,
  );
  const icon = nodes.find(({ name }) => name === 'Icon');
  const plain = nodes.find(({ name }) => name === 'Plain');
  expect(icon?.type).toBe('rect');
  expect(icon?.components.exportSettings?.settings).toEqual([
    { format: 'png', scale: 2, suffix: '@2x' },
    { format: 'jpg', scale: 1, suffix: '' },
    { format: 'jpg', scale: 1, suffix: '' },
    { format: 'svg', scale: 1, suffix: '', contentsOnly: true },
    { format: 'pdf', scale: 1, suffix: '' },
    { format: 'png', scale: 1, suffix: '' },
  ]);
  expect(plain?.type).toBe('rect');
  expect(plain?.components.exportSettings).toBeUndefined();
  expect(push).not.toHaveBeenCalled();
});

it('fits PNG width and JPEG height to an imported layer and warns about resizing', () => {
  const push = vi.fn();
  const cover = treeNode('RECTANGLE', 'Cover', {
    size: { x: 640, y: 360 },
    exportSettings: [
      {
        imageType: 'PNG',
        suffix: '-wide',
        contentsOnly: true,
        constraint: { type: 'CONTENT_WIDTH', value: 1280 },
      },
      { imageType: 'JPEG', constraint: { type: 'CONTENT_HEIGHT', value: 180 } },
    ],
  });
  const { nodes } = convertFigmaTree([cover], [], new Map(), new Map(), push);
  expect(nodes[0]?.components.exportSettings?.settings).toEqual([
    { format: 'png', scale: 2, suffix: '-wide', contentsOnly: true },
    { format: 'jpg', scale: 0.5, suffix: '' },
  ]);
  expect(push.mock.calls).toEqual([
    ['Export', expect.stringMatching(/1280.*resiz/i), nodes[0]?.id],
    ['Export', expect.stringMatching(/180.*resiz/i), nodes[0]?.id],
  ]);
});

it('uses transformed visual bounds for layers and the local crop for slices', () => {
  const exportSettings = [
    { imageType: 'PNG', constraint: { type: 'WIDTH', value: 200 } },
  ];
  const size = { x: 100, y: 40 };
  const transform = { m00: 0, m01: -1, m02: 40, m10: 1, m11: 0, m12: 0 };
  const { nodes } = convertFigmaTree(
    [
      treeNode('FRAME', 'Rotated', { transform }, [
        treeNode('RECTANGLE', 'Child', { size, exportSettings }),
      ]),
      treeNode('SLICE', 'Slice', { size, transform, exportSettings }),
    ],
    [],
    new Map(),
  );
  const scale = (name: string) =>
    nodes.find((n) => n.name === name)?.components.exportSettings?.settings[0]
      ?.scale;
  expect(scale('Child')).toBe(5);
  expect(scale('Slice')).toBe(2);
});

it('includes paint and visible overflow only when the preset uses it', () => {
  const constraint = { type: 'HEIGHT', value: 220 };
  const { nodes } = convertFigmaTree(
    [
      treeNode(
        'FRAME',
        'Tile',
        {
          strokeWeight: 2,
          strokeAlign: 'OUTSIDE',
          strokePaints: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }],
          effects: [{ type: 'DROP_SHADOW', radius: 3 }],
          exportSettings: [
            { constraint, contentsOnly: true },
            { constraint, contentsOnly: false },
          ],
        },
        [
          treeNode('RECTANGLE', 'Overflow', { size: { x: 100, y: 215 } }),
          treeNode('RECTANGLE', 'Hidden', {
            visible: false,
            size: { x: 100, y: 880 },
          }),
        ],
      ),
    ],
    [],
    new Map(),
  );
  const presets = nodes.find((n) => n.name === 'Tile')?.components
    .exportSettings?.settings;
  expect(presets?.map((s) => s.scale)).toEqual([2, 1]);
});

it('falls back for invalid, over-budget and vector pixel constraints', () => {
  const push = vi.fn();
  const settings = convertExportSettings(
    {
      size: { x: 800, y: 100 },
      exportSettings: [
        { imageType: 'JPG', constraint: { type: 'HEIGHT', value: 600 } },
        { imageType: 'PNG', constraint: { type: 'WIDTH', value: 0 } },
        { imageType: 'PNG', constraint: { type: 'WIDTH', value: NaN } },
        { imageType: 'PDF', constraint: { type: 'WIDTH', value: 1600 } },
      ],
    },
    push,
  );
  expect(settings.map((s) => s.scale)).toEqual([1, 1, 1, 1]);
  expect(push).toHaveBeenCalledTimes(4);
});

it('drops an unsupported format and reports each viewport or legacy SVG normalization', () => {
  const push = vi.fn();
  const result = convertExportSettings(
    {
      exportSettings: [
        { imageType: 'PNG', constraint: { type: 'CONTENT_WIDTH', value: 512 } },
        { imageType: 'WEBP' },
        {
          imageType: 'PNG',
          constraint: { type: 'CONTENT_HEIGHT', value: 256 },
        },
        { imageType: 'SVG', constraint: { type: 'CONTENT_SCALE', value: 3 } },
      ],
    },
    push,
  );
  expect(result).toEqual([
    { format: 'png', scale: 1, suffix: '' },
    { format: 'png', scale: 1, suffix: '' },
    { format: 'svg', scale: 1, suffix: '' },
  ]);
  expect(push.mock.calls).toEqual([
    ['Export', expect.stringContaining('width')],
    ['Export', expect.stringContaining('WEBP')],
    ['Export', expect.stringContaining('height')],
    ['Export', expect.stringContaining('SVG')],
  ]);
});
