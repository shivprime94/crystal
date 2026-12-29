import { describe, expect, it } from 'vitest';
import { DEFAULT_FLEX_LAYOUT } from '@repo/engine/layout';
import { buildTextDocFragment } from '@repo/engine/nodes';
import { createTestNode } from '@repo/engine/testing';
import { createDefaultStroke, solidFill } from '@repo/paint';
import { perCornerValue } from '@repo/shared';
import { inspectLayerCss } from '@/features/editor/core/operations/inspectLayerCss';

const red = { r: 1, g: 0, b: 0, a: 1 };

describe('inspectLayerCss', () => {
  it('omits unsafe font names from copied declarations', () => {
    const node = createTestNode('text');
    node.components.text!.doc = buildTextDocFragment([
      {
        runs: [
          {
            text: 'title',
            marks: [
              {
                type: 'fontFamily',
                attrs: { value: "A';}</style>", tokenRef: null },
              },
            ],
          },
        ],
      },
    ]);
    const { css, omitted } = inspectLayerCss(node);
    expect(css).not.toContain('font-family');
    expect(css).not.toContain('</style>');
    expect(omitted).toContain('unsafe values');
  });

  it('exports the local box, visible paint, inside stroke and CSS corner order', () => {
    const node = createTestNode('rect', {
      transform: { x: 125, y: 75, width: 96, height: 36, rotation: 12 },
      cornerRadius: {
        cornerRadius: perCornerValue({
          topLeft: 12,
          topRight: 4,
          bottomLeft: 8,
          bottomRight: 6,
        }),
      },
      fills: { fills: [solidFill(red), solidFill(red, { visible: false })] },
      strokes: { strokes: [{ ...createDefaultStroke(), position: 'inside' }] },
    });
    const { css, omitted } = inspectLayerCss(node);
    expect(omitted).toEqual([]);
    expect(css).toContain('width: 96px;\nheight: 36px;');
    expect(css).toContain('border-radius: 12px 4px 6px 8px;');
    expect(css).toContain('transform: rotate(12deg);');
    expect(css).toContain('background: #ff0000;');
    expect(css).toContain('border: 1px solid #000000;');
    expect(css).not.toContain('125');
  });

  it('uses the engine matrix about the center for a skewed mirrored layer', () => {
    const node = createTestNode('rect', {
      transform: { flipHorizontal: true, skew: 30 },
    });
    expect(inspectLayerCss(node).css).toContain(
      'transform: matrix(-1, 0, 0.5, 0.8660254, 0, 0);',
    );
  });

  it('maps vertical auto layout to physical padding, cross alignment and wrap gaps', () => {
    const node = createTestNode('frame', {
      children: {
        flexLayout: {
          ...DEFAULT_FLEX_LAYOUT,
          direction: 'vertical',
          wrap: true,
          alignment: { horizontal: 'center', vertical: 'end' },
          counterAxis: { mode: 'auto', gap: 16 },
          padding: { top: 1, right: 2, bottom: 3, left: 4 },
        },
      },
    });
    const { css } = inspectLayerCss(node);
    expect(css).toContain('flex-direction: column;');
    expect(css).toContain('justify-content: end;');
    expect(css).toContain('align-items: center;');
    expect(css).toContain('padding: 1px 2px 3px 4px;');
    expect(css).toContain('column-gap: 16px;');
  });

  it('reports unsupported paints and effects without copying their data', () => {
    const node = createTestNode('rect', {
      fills: {
        fills: [
          {
            paint: {
              type: 'image',
              imageHash: 'private-image',
              scaleMode: 'fit',
            },
            opacity: 1,
            visible: true,
          },
        ],
      },
      strokes: { strokes: [createDefaultStroke()] },
      effects: { effects: [{ type: 'blur', radius: 12, visible: true }] },
    });
    const result = inspectLayerCss(node);
    expect(result.omitted).toEqual(['fill', 'stroke', 'effects']);
    expect(result.css).not.toMatch(/background|private-image|border:|blur/);
  });

  it('preserves shared typography and omits mixed properties', () => {
    const node = createTestNode('text');
    node.components.text!.doc = buildTextDocFragment([
      {
        runs: [
          {
            text: 'first',
            marks: [
              { type: 'fontWeight', attrs: { value: 700, tokenRef: null } },
            ],
          },
          { text: 'second', marks: [] },
        ],
      },
    ]);
    const { css, omitted } = inspectLayerCss(node);
    expect(css).toContain('font-size: 16px;');
    expect(css).not.toContain('font-weight:');
    expect(omitted).toContain('mixed text styles');
  });
});
