import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { it, expect } from 'vitest';
import { createLocalWorkspaceCatalog } from '@repo/workspace';
import { FileOptions } from '@/features/editor/templates/primary/projects-sidebar/FileOptions';
import {
  WorkspaceCatalogContext,
  type WorkspaceCatalogContextValue,
} from '@/features/workspace-catalog';
import { createWorkspaceDocumentService } from '@/features/workspace-runtime/workspaceDocumentService';
import { RouterProvider } from '@/navigation/RouterProvider';
import { localLibraryFixture } from '../workspace-runtime/_library';

it('saves a named version from the file menu and lists it when the dialog reopens', async () => {
  const lib = localLibraryFixture();
  const catalog = await createLocalWorkspaceCatalog({
    storage: lib.storage,
    values: lib.values,
    origin: lib.ref.origin,
    bootstrapUserId: lib.ref.origin.accountId,
    seedWorkspace: false,
  });
  const documents = createWorkspaceDocumentService({ localLibrary: lib.host });
  const opened = await documents.open(lib.ref, new AbortController().signal);
  const value: WorkspaceCatalogContextValue = {
    catalog,
    origin: lib.ref.origin,
    identity: await catalog.getLocalIdentity(),
    queryOptions: {
      networkMode: 'always',
      retry: false,
      staleTime: Infinity,
      refetchOnWindowFocus: false,
    },
    mutationOptions: { networkMode: 'always', retry: false },
  };
  const client = new QueryClient();
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider>
        <WorkspaceCatalogContext value={{ status: 'ready', value }}>
          <FileOptions doc={opened.doc} name='Home' onRename={() => {}} />
        </WorkspaceCatalogContext>
      </RouterProvider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  const show = async () => {
    await user.click(screen.getByRole('button', { name: 'File options' }));
    await user.click(
      await screen.findByRole('menuitem', { name: 'Version history…' }),
    );
  };
  try {
    await show();
    expect(await screen.findByText('No saved versions yet')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save version' });
    expect(save.hasAttribute('disabled')).toBe(true);
    await user.type(
      screen.getByRole('textbox', { name: 'Version name' }),
      'Before review',
    );
    await user.click(save);
    expect(await screen.findByText('Before review')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await show();
    expect(
      await screen.findByRole('button', {
        name: 'Restore Before review as copy',
      }),
    ).toBeTruthy();
  } finally {
    view.unmount();
    client.clear();
    await opened.close();
    await documents.flush();
    await catalog.destroy();
  }
});
