import type { BaseNode } from '@repo/engine/nodes';
import type { SceneGraphLike } from '@repo/engine/scene';
import { Button } from '@repo/ui-kit/buttons/Button';
import {
  canRadialRepeat,
  REPEAT_LIMITS,
} from '@/features/editor/core/operations/radialRepeat';
import { useWorkspaceEditable } from '@/features/editor/core/hooks/useWorkspaceEditable';
import { useEditingPathId } from '@/features/editor/core/hooks/useSelection';
import { useWorkspaceDoc } from '@/features/editor/core/workspace/WorkspaceDocContext';
import { useRadialRepeat } from '../hooks/useRadialRepeat';
import { Properties } from '../index';
import { PropertyInput } from '../inputs';

function RepeatControls({ node }: { node: BaseNode }) {
  const { state, actions } = useRadialRepeat(node);
  const { count, radius, rotate, preview, size, width, height } = state;
  return (
    <Properties.Stack>
      <svg
        aria-label='Radial placement preview'
        role='img'
        viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`}
        className='h-28 w-full rounded-md bg-bg-secondary py-2 text-foreground'
      >
        <circle
          r={radius}
          fill='none'
          stroke='currentColor'
          opacity='0.25'
          strokeDasharray='3 3'
          vectorEffect='non-scaling-stroke'
        />
        {preview.map(({ x, y, angle }, index) => (
          <rect
            key={index}
            transform={`translate(${x} ${y}) rotate(${angle})`}
            x={-width / 2}
            y={-height / 2}
            width={width}
            height={height}
            rx={node.type === 'ellipse' ? width / 2 : undefined}
            ry={node.type === 'ellipse' ? height / 2 : undefined}
            fill='currentColor'
            className={index === 0 ? 'text-primary' : 'opacity-50'}
            stroke='currentColor'
            vectorEffect='non-scaling-stroke'
          />
        ))}
      </svg>
      <Properties.Grid>
        <PropertyInput
          label='Count'
          ariaLabel='Total shapes'
          value={count}
          min={REPEAT_LIMITS.minCount}
          max={REPEAT_LIMITS.maxCount}
          step={1}
          precision={0}
          onChange={actions.setCount}
        />
        <PropertyInput
          label='Radius'
          ariaLabel='Repeat radius'
          value={radius}
          min={REPEAT_LIMITS.minRadius}
          max={REPEAT_LIMITS.maxRadius}
          suffix='px'
          onChange={actions.setRadius}
        />
      </Properties.Grid>
      <Properties.Checkbox
        label='Rotate copies'
        checked={rotate}
        onChange={actions.setRotate}
      />
      <p className='text-caption text-app-label-muted'>
        Count includes the original at the top.
      </p>
      <Button
        busy={state.busy}
        disabled={!preview.length}
        onClick={actions.apply}
      >
        {count === 2 ? 'Create 1 copy' : `Create ${count - 1} copies`}
      </Button>
    </Properties.Stack>
  );
}

export function RadialRepeatSection({
  node,
  graph,
}: {
  node: BaseNode;
  graph: SceneGraphLike;
}) {
  const editable = useWorkspaceEditable(useWorkspaceDoc());
  const editingPath = useEditingPathId();
  if (!editable || editingPath || !canRadialRepeat(graph, node)) return null;
  return (
    <Properties.Section label='Radial repeat' defaultOpen={false}>
      <RepeatControls key={node.id} node={node} />
    </Properties.Section>
  );
}
