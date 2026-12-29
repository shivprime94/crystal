import { Minus } from '@repo/ui-kit/icons';
import type { ExportSetting } from '@repo/engine/nodes';
import { PropertySelect } from '../components/PropertySelect';
import { IconButton } from '@repo/ui-kit/buttons/IconButton';
import { Properties } from '../index';
import { PropertyInput } from '../inputs';
import {
  MIN_EXPORT_SCALE,
  type rasterExportSize,
} from '@/features/editor/core/operations/export/rasterExportSize';

const FORMAT_OPTIONS: { value: ExportSetting['format']; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'jpg', label: 'JPG' },
  { value: 'svg', label: 'SVG' },
  { value: 'pdf', label: 'PDF' },
];

export function ExportRow({
  setting,
  size,
  onUpdate,
  onRemove,
}: {
  setting: ExportSetting;
  size: ReturnType<typeof rasterExportSize>;
  onUpdate: (patch: Partial<ExportSetting>) => void;
  onRemove?: () => void;
}) {
  return (
    <Properties.Stack>
      <Properties.Field
        gutter={
          onRemove ? (
            <IconButton
              icon={Minus}
              variant='compact'
              tooltip='Remove export'
              ariaLabel='Remove export'
              onClick={onRemove}
            />
          ) : undefined
        }
      >
        <div className='flex min-w-0 gap-2'>
          {setting.format !== 'svg' && (
            <PropertyInput
              ariaLabel='Scale'
              value={setting.scale}
              suffix='×'
              min={MIN_EXPORT_SCALE}
              precision={4}
              step={1}
              onChange={(v) => onUpdate({ scale: v })}
              className='w-[60px] shrink-0'
            />
          )}
          <PropertySelect
            aria-label='Export format'
            value={setting.format}
            onChange={(v) => {
              const format = v as ExportSetting['format'];
              onUpdate(format === 'svg' ? { format, scale: 1 } : { format });
            }}
            options={FORMAT_OPTIONS}
            className='min-w-0 flex-1'
          />
        </div>
      </Properties.Field>
      {size && (
        <Properties.Grid>
          {(['width', 'height'] as const).map((axis) => {
            const field = size[axis];
            return (
              <PropertyInput
                key={axis}
                label={axis === 'width' ? 'W' : 'H'}
                ariaLabel={`Export ${axis}`}
                labelTooltip={`Set scale from the current layer ${axis}`}
                value={field.value}
                min={field.min}
                max={field.max}
                readOnly={field.readOnly}
                suffix='px'
                onChange={(pixels) => onUpdate({ scale: field.scale(pixels) })}
              />
            );
          })}
        </Properties.Grid>
      )}
    </Properties.Stack>
  );
}
