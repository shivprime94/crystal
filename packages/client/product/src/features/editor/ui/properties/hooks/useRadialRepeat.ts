import { useState } from 'react';
import type { BaseNode } from '@repo/engine/nodes';
import { notify } from '@repo/ui-kit/feedback/notify';
import {
  radialPlacements,
  radialRepeat,
  REPEAT_LIMITS,
} from '@/features/editor/core/operations/radialRepeat';
import { useOptionalCanvasSession } from '@/features/editor/core/workspace/CanvasSessionContext';

export function useRadialRepeat(node: BaseNode) {
  const canvas = useOptionalCanvasSession();
  const { width, height, rotation } = node.components.transform;
  const [count, setCount] = useState(8);
  const [radius, setRadius] = useState(() =>
    Math.min(
      REPEAT_LIMITS.maxRadius,
      Math.ceil(1.5 * Math.max(width, height, 1)),
    ),
  );
  const [rotate, setRotate] = useState(true);
  const [busy, setBusy] = useState(false);
  const options = { count, radius, rotate };
  const placements = radialPlacements(options);
  const size = 2 * radius + Math.hypot(width, height);
  const previewWidth = Math.max(width, size / 100);
  const previewHeight = Math.max(height, size / 100);
  const preview = placements.map(({ offset, turn }) => ({
    x: offset.x,
    y: offset.y - radius,
    angle: rotation + turn,
  }));

  async function apply() {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await radialRepeat(node.id, options, canvas ?? undefined)))
        notify('Select an editable shape outside the layout flow.', {
          severity: 'error',
        });
    } catch {
      notify('Could not create the radial repeat.', { severity: 'error' });
    } finally {
      setBusy(false);
    }
  }
  return {
    state: {
      count,
      radius,
      rotate,
      busy,
      preview,
      size,
      width: previewWidth,
      height: previewHeight,
    },
    actions: {
      setCount: (value: number) => setCount(Math.round(value)),
      setRadius,
      setRotate,
      apply,
    },
  };
}
