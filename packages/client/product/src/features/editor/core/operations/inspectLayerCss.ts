import { transformAffine } from '@repo/engine/geometry';
import type { FlexLayout } from '@repo/engine/layout';
import {
  buildMarkStyle,
  scanTextStyles,
  type BaseNode,
  type TextStyleSample,
} from '@repo/engine/nodes';
import {
  printCssColor,
  printCssEffect,
  printCssGradient,
  type Fill,
} from '@repo/paint';
import { cornersToTuple } from '@repo/shared';

function lengths(values: readonly number[]) {
  const sides = values.every((v) => v === values[0]) ? [values[0]] : values;
  return sides.map((v) => `${v}px`).join(' ');
}

function fillValue({ paint, opacity, blendMode }: Fill, solidOnly = false) {
  if (blendMode && blendMode !== 'normal') return null;
  if (paint.type === 'solid')
    return printCssColor({ ...paint.color, a: paint.color.a * opacity });
  if (
    solidOnly ||
    opacity !== 1 ||
    paint.type === 'diamond-gradient' ||
    paint.type === 'image' ||
    paint.type === 'program'
  )
    return null;
  return printCssGradient(paint);
}

function textDeclarations(sample: TextStyleSample) {
  const fills = sample.fills.filter((fill) => fill.visible);
  const color = fills.length === 1 && fillValue(fills[0], true);
  const styles = [
    buildMarkStyle('fontFamily', sample.family),
    buildMarkStyle('fontSize', sample.size),
    buildMarkStyle('fontWeight', sample.weight),
    buildMarkStyle('letterSpacing', sample.letterSpacing),
    sample.lineHeight && sample.lineHeight.unit !== 'auto'
      ? buildMarkStyle('lineHeight', sample.lineHeight)
      : null,
    buildMarkStyle('textCase', sample.textCase),
    ['left', 'center', 'right', 'justify'].includes(sample.textAlign)
      ? `text-align:${sample.textAlign}`
      : null,
  ];
  return [
    ...styles.map((style) => style?.replace(':', ': ')),
    color ? `color: ${color}` : null,
  ];
}

function layoutDeclarations(layout: FlexLayout) {
  const { padding, direction, distribution, alignment } = layout;
  const row = direction === 'horizontal';
  const primary = alignment[direction];
  const cross = row ? alignment.vertical : alignment.horizontal;
  const justify =
    distribution.mode === 'packed'
      ? primary === 'baseline'
        ? 'start'
        : primary
      : `space-${distribution.mode}`;
  return [
    'display: flex',
    `flex-direction: ${row ? 'row' : 'column'}`,
    `justify-content: ${justify}`,
    `align-items: ${cross}`,
    `padding: ${lengths([padding.top, padding.right, padding.bottom, padding.left])}`,
  ];
}

export function inspectLayerCss(node: BaseNode) {
  const { appearance, transform, children, cornerRadius, cornerSmoothing } =
    node.components;
  const { width, height, rotation, skew, flipHorizontal } = transform;
  const declarations = [`width: ${width}px`, `height: ${height}px`];
  const omitted: string[] = [];
  const box = ['frame', 'rect', 'ellipse', 'section'].includes(node.type);

  if (skew || flipHorizontal) {
    const { a, b, c, d } = transformAffine(transform);
    const matrix = [a, b, c, d].map((v) => Number(v.toFixed(8)));
    declarations.push(`transform: matrix(${matrix.join(', ')}, 0, 0)`);
  } else if (rotation) declarations.push(`transform: rotate(${rotation}deg)`);
  if (!appearance.visible) declarations.push('visibility: hidden');
  if (appearance.opacity !== 1)
    declarations.push(`opacity: ${appearance.opacity}`);
  const blend = appearance.blendMode;
  if (blend === 'linear-burn') omitted.push('blend mode');
  else if (blend !== 'normal')
    declarations.push(
      `mix-blend-mode: ${blend === 'linear-dodge' ? 'plus-lighter' : blend}`,
    );

  const layout = children?.flexLayout;
  if (layout) {
    declarations.push('box-sizing: border-box', ...layoutDeclarations(layout));
    if (layout.distribution.mode === 'packed' && layout.distribution.gap >= 0)
      declarations.push(`gap: ${layout.distribution.gap}px`);
    else if (layout.distribution.gap < 0) omitted.push('negative gap');
    if (layout.wrap) {
      declarations.push('flex-wrap: wrap');
      if (layout.counterAxis.mode === 'space-between')
        declarations.push('align-content: space-between');
      else if (
        layout.counterAxis.gap !== undefined &&
        layout.counterAxis.gap >= 0
      )
        declarations.push(
          `${layout.direction === 'horizontal' ? 'row' : 'column'}-gap: ${layout.counterAxis.gap}px`,
        );
      if (layout.wrapTrackSizing) omitted.push('equal tracks');
    }
  }
  if (children?.clipContent) declarations.push('overflow: hidden');
  if (node.type === 'ellipse') declarations.push('border-radius: 50%');
  else if (cornerRadius && box) {
    const radius = cornerRadius.cornerRadius;
    const corners =
      radius.kind === 'uniform'
        ? [radius.value]
        : cornersToTuple(radius.values);
    if (corners.some((r) => r > 0))
      declarations.push(`border-radius: ${lengths(corners)}`);
    if (cornerSmoothing?.cornerSmoothing) omitted.push('corner smoothing');
  }

  if (node.type === 'text') {
    const runs = scanTextStyles({
      getAllNodes: () => new Map([[node.id, node]]),
    });
    const styles = runs.map(textDeclarations);
    const common = styles[0] ?? [];
    for (const [i, style] of common.entries()) {
      if (styles.some((other) => other[i] !== style)) {
        if (!omitted.includes('mixed text styles'))
          omitted.push('mixed text styles');
      } else if (style) declarations.push(style);
    }
    if (!runs.length) omitted.push('text styles');
    else if (!common.at(-1)) omitted.push('text fill');
  } else if (box) {
    const fills =
      node.components.fills?.fills.filter((fill) => fill.visible) ?? [];
    const background = fills.length === 1 && fillValue(fills[0]);
    if (background) declarations.push(`background: ${background}`);
    else if (fills.length) omitted.push('fill');
  } else if (node.type === 'image') omitted.push('image content');
  else if (node.type !== 'group') omitted.push('vector geometry and paint');

  const strokes =
    node.components.strokes?.strokes.filter((stroke) => stroke.visible) ?? [];
  const stroke = strokes[0];
  if (stroke) {
    const color = fillValue(stroke, true);
    if (
      box &&
      strokes.length === 1 &&
      color &&
      !stroke.dashPattern?.length &&
      stroke.position === 'inside' &&
      stroke.weight.kind === 'uniform' &&
      (!layout || layout.strokesIncludedInLayout)
    ) {
      if (!layout) declarations.push('box-sizing: border-box');
      declarations.push(`border: ${stroke.weight.value}px solid ${color}`);
    } else omitted.push('stroke');
  }

  const effects =
    node.components.effects?.effects.filter((effect) => effect.visible) ?? [];
  const effect = effects[0];
  if (effect) {
    const shadow =
      box &&
      effects.length === 1 &&
      (effect.type === 'dropShadow' || effect.type === 'innerShadow') &&
      (!effect.blendMode || effect.blendMode === 'normal') &&
      printCssEffect({ ...effect, blendMode: undefined });
    if (shadow) declarations.push(`box-shadow: ${shadow}`);
    else omitted.push('effects');
  }
  const safe = declarations.filter(
    (line) => !/[;{}<>\r\n\f]|\/\*|url\s*\(/i.test(line),
  );
  if (safe.length !== declarations.length) omitted.push('unsafe values');
  return { css: safe.join(';\n') + ';', omitted };
}
