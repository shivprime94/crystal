import type { FigmaExportSettings, FigmaNodeChange } from './parseFigFile';
import {
  getEffectPadding,
  getNodeStrokeOutset,
  mapAffineBoxBounds,
  nodeWorldAffine,
  unionBounds,
  type Bounds,
} from '@repo/engine/geometry';
import { DEFAULT_EXPORT_LIMITS } from '@/features/editor/core/operations/exportPolicy';
import type { BaseNode, ExportSetting } from '@repo/engine/nodes';
import type { PushWarning } from './importWarnings';

/**
 * Map a Figma `imageType` enum to the engine's export format. Accepts the
 * internal `.fig` kiwi enum names (`PNG` / `JPG` / `SVG` / `PDF`) and is
 * tolerant of plugin-API-style aliases (`JPEG`). Unknown formats → null (the
 * entry is dropped: the engine models exactly these four).
 */
function mapFormat(raw: string | undefined): ExportSetting['format'] | null {
  const t = (raw ?? 'PNG').toUpperCase();
  if (t.includes('PNG')) return 'png';
  if (t.includes('JPG') || t.includes('JPEG')) return 'jpg';
  if (t.includes('SVG')) return 'svg';
  if (t.includes('PDF')) return 'pdf';
  return null;
}

type Size = Pick<Bounds, 'width' | 'height'>;
type MeasureExport = (contentsOnly: boolean) => Size | undefined;
const maxDimension = Math.sqrt(DEFAULT_EXPORT_LIMITS.maxPixels ?? 0);

function mapScale(
  preset: FigmaExportSettings,
  format: ExportSetting['format'],
  measure: MeasureExport,
  push?: PushWarning,
): number {
  const constraint = preset.constraint;
  if (!constraint) return 1;
  if (format === 'svg') {
    push?.(
      'Export',
      'A legacy SVG scale constraint was normalized to 1× (current Figma SVG exports have no scale constraint)',
    );
    return 1;
  }
  const type = (constraint.type ?? 'CONTENT_SCALE').toUpperCase();
  const pixels = constraint.value;
  if (type.includes('SCALE')) return pixels ?? 1;
  const axis =
    type === 'CONTENT_WIDTH' || type === 'WIDTH'
      ? 'width'
      : type === 'CONTENT_HEIGHT' || type === 'HEIGHT'
        ? 'height'
        : null;
  if (!axis) {
    push?.('Export', 'An unknown export size was set to 1×.');
    return 1;
  }
  if (
    (format === 'png' || format === 'jpg') &&
    pixels !== undefined &&
    Number.isInteger(pixels) &&
    pixels > 0
  ) {
    const size = measure(preset.contentsOnly ?? true);
    if (size && size.width > 0 && size.height > 0) {
      const scale = pixels / size[axis];
      if (
        scale >= 0.1 &&
        Math.max(size.width, size.height) * scale <= maxDimension
      ) {
        push?.(
          'Export',
          `Converted the fixed ${pixels}px ${axis} to a scale. Resizing the layer changes the exported dimensions.`,
        );
        return scale;
      }
    }
  }
  push?.(
    'Export',
    `The fixed ${axis} could not be used for this export. The scale was set to 1×.`,
  );
  return 1;
}

export function convertExportSettings(
  nc: FigmaNodeChange,
  push?: PushWarning,
  measure: MeasureExport = () =>
    nc.size && { width: nc.size.x, height: nc.size.y },
): ExportSetting[] {
  const raw = nc.exportSettings;
  if (!raw || raw.length === 0) return [];

  const result: ExportSetting[] = [];
  for (const e of raw) {
    const format = mapFormat(e.imageType);
    if (!format) {
      push?.(
        'Export',
        `An unsupported "${e.imageType ?? 'unknown'}" export format was dropped`,
      );
      continue;
    }

    const scale = mapScale(e, format, measure, push);
    const setting: ExportSetting = { format, scale, suffix: e.suffix ?? '' };
    if (e.contentsOnly != null) setting.contentsOnly = e.contentsOnly;
    result.push(setting);
  }
  return result;
}

export function applyExportSettings(
  nodes: readonly BaseNode[],
  sources: ReadonlyMap<string, FigmaNodeChange>,
  push: PushWarning,
) {
  let byId: Map<string, BaseNode> | undefined;
  let children: Map<string, BaseNode[]> | undefined;
  const visualBounds = (node: BaseNode): Bounds | undefined => {
    const index = (byId ??= new Map(nodes.map((n) => [n.id, n])));
    const world = nodeWorldAffine({ getNode: (id) => index.get(id) }, node.id);
    const { width, height } = node.components.transform;
    const box = mapAffineBoxBounds(world, width, height);
    if (!box) return undefined;
    const pad = getNodeStrokeOutset(node) + getEffectPadding(node);
    return {
      x: box.x - pad,
      y: box.y - pad,
      width: box.width + 2 * pad,
      height: box.height + 2 * pad,
    };
  };
  function measure(node: BaseNode, contentsOnly: boolean): Size | undefined {
    if (node.type === 'slice') return node.components.transform;
    const root = visualBounds(node);
    if (!root) return undefined;
    if (
      contentsOnly ||
      !node.components.children ||
      !node.components.appearance.visible
    )
      return root;
    if (!children) {
      children = new Map();
      for (const child of nodes) {
        if (!child.parentId || !child.components.appearance.visible) continue;
        const list = children.get(child.parentId) ?? [];
        list.push(child);
        children.set(child.parentId, list);
      }
    }
    const stack = [...(children.get(node.id) ?? [])];
    const boxes = [root];
    while (stack.length) {
      const next = stack.pop()!;
      const box = visualBounds(next);
      if (!box) return undefined;
      boxes.push(box);
      for (const child of children.get(next.id) ?? []) stack.push(child);
    }
    return unionBounds(boxes) ?? root;
  }
  for (const node of nodes) {
    const source = sources.get(node.id);
    if (!source?.exportSettings?.length) continue;
    let own: Size | undefined;
    let subtree: Size | undefined;
    const settings = convertExportSettings(
      source,
      (feature, reason) => push(feature, reason, node.id),
      (contentsOnly) =>
        contentsOnly
          ? (own ??= measure(node, true))
          : (subtree ??= measure(node, false)),
    );
    if (settings.length > 0) node.components.exportSettings = { settings };
  }
}
