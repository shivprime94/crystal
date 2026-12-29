import { Copy, Frame } from '@repo/ui-kit/icons';
import {
  ContextMenu,
  MENU_LABEL_CLASS_NAME,
  MENU_NOTE_CLASS_NAME,
} from '@repo/ui-kit/overlays';
import { useReadyForDev } from '@/features/editor/core/hooks/useReadyForDev';
import { REPLAY_PRIVATE } from '@/features/observability/replayMasking';

function ReadyFrameItems() {
  const { state, actions, meta } = useReadyForDev();
  return (
    <>
      <p className={MENU_LABEL_CLASS_NAME}>Personal list on this device</p>
      {meta.canMark ? (
        <ContextMenu.Item onSelect={actions.toggle}>
          {state.ready ? 'Remove frame from list' : 'Mark frame ready'}
        </ContextMenu.Item>
      ) : (
        <p className={MENU_NOTE_CLASS_NAME}>
          Select one frame to mark it ready.
        </p>
      )}
      {state.frames.length > 0 && (
        <>
          <ContextMenu.Item onSelect={actions.copy} icon={<Copy />}>
            Copy list
          </ContextMenu.Item>
          <ContextMenu.Separator />
          <p className={MENU_LABEL_CLASS_NAME}>Jump to frame</p>
          <div className='max-h-[40vh] overflow-y-auto' {...REPLAY_PRIVATE}>
            {state.frames.map(({ id, page, name }) => (
              <ContextMenu.Item
                key={id}
                onSelect={() => actions.jump(id)}
                icon={<Frame />}
              >
                <span className='flex min-w-0 max-w-56 flex-col'>
                  <span className='truncate'>{name}</span>
                  <span className='truncate text-caption text-app-label-muted'>
                    {page}
                  </span>
                </span>
              </ContextMenu.Item>
            ))}
          </div>
        </>
      )}
    </>
  );
}

export function ReadyForDevMenu() {
  return (
    <ContextMenu.Sub>
      <ContextMenu.SubTrigger>Ready for dev</ContextMenu.SubTrigger>
      <ContextMenu.SubContent>
        <ReadyFrameItems />
      </ContextMenu.SubContent>
    </ContextMenu.Sub>
  );
}
