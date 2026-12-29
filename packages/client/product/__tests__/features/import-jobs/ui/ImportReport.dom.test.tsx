import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { createNode } from '@repo/engine/nodes';
import { attachImportReport } from '@/features/import-jobs/core/importReport';
import { ImportJobNotice } from '@/features/import-jobs/ui/ImportJobNotice';
import { selectAndFrameNodes } from '@/features/editor/core/operations/viewport/selectAndFrameNodes';
import { renderWithDoc } from '../../../_test-utils';

vi.mock(
  '@/features/editor/core/operations/viewport/selectAndFrameNodes',
  () => ({
    selectAndFrameNodes: vi.fn(() => true),
  }),
);

afterEach(cleanup);

it('reports changed layers and skipped content and filters a large file', async () => {
  const { doc, user } = await renderWithDoc(<ImportJobNotice />, {
    setup: async (workspace) => {
      const page = workspace.getUserPages()[0]!;
      await workspace.atomic('Import', () => {
        page.sceneGraph.addNode(
          { ...createNode('frame', {}), id: 'hero', name: 'Hero' },
          null,
        );
      });
      attachImportReport(workspace, [
        ...Array.from({ length: 16 }, (_, i) => ({
          feature: 'Layer type',
          reason: 'Skipped connector ' + i,
        })),
        { feature: 'Effect', reason: 'Noise was dropped', nodeId: 'hero' },
      ]);
    },
  });
  await user.click(screen.getByRole('button', { name: /Import report/ }));
  expect(screen.getAllByRole('listitem')).toHaveLength(15);
  expect(
    screen.getByText('Skipped connector 0').closest('[data-replay-private]'),
  ).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Next changes' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  await user.selectOptions(screen.getByLabelText('Filter changes'), 'Effect');
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.getByText('Noise was dropped')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: /Hero/ }));
  expect(selectAndFrameNodes).toHaveBeenCalledWith(
    doc,
    ['hero'],
    expect.anything(),
    null,
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(screen.getByRole('button', { name: /Import report/ }));
  expect(screen.getByText('Noise was dropped')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('leaves files without changes alone', async () => {
  await renderWithDoc(<ImportJobNotice />, {
    setup: (doc) => attachImportReport(doc, []),
  });
  expect(screen.queryByRole('button', { name: /Import report/ })).toBeNull();
});
