import { resolveExportTarget } from '@repo/engine/export';
import { getNodeRotatedVisualBounds } from '@repo/engine/geometry';
import type { ExportSetting } from '@repo/engine/nodes';
import type { SceneGraphLike } from '@repo/engine/scene';
import { DEFAULT_EXPORT_LIMITS, MAX_EXPORT_DIMENSION } from '../exportPolicy';

export const MIN_EXPORT_SCALE = 0.1;

export function rasterExportSize(
  graph: SceneGraphLike,
  nodeId: string,
  setting: ExportSetting,
) {
  if (setting.format !== 'png' && setting.format !== 'jpg') return null;
  const target = resolveExportTarget(
    graph,
    nodeId,
    setting.contentsOnly ?? true,
  );
  if (!target) return null;
  const { width, height } =
    target.kind === 'slice-region'
      ? target
      : getNodeRotatedVisualBounds(graph, nodeId);
  if (!(width > 0 && height > 0)) return null;

  const limits = setting.limits ?? DEFAULT_EXPORT_LIMITS;
  const maxScale = Math.min(
    MAX_EXPORT_DIMENSION / Math.max(width, height),
    Math.sqrt(
      (limits.maxPixels ?? Infinity) /
        Math.max(width * height, target.width * target.height),
    ),
  );
  if (!Number.isFinite(maxScale) || maxScale < MIN_EXPORT_SCALE) return null;

  const dimension = (extent: number) => {
    const min = Math.max(1, Math.ceil(extent * MIN_EXPORT_SCALE));
    const max = Math.floor(extent * maxScale);
    return {
      value: Math.ceil(Math.fround(extent * setting.scale)),
      min,
      max,
      readOnly: min > max,
      scale: (pixels: number) => pixels / extent,
    };
  };
  return { width: dimension(width), height: dimension(height) };
}
