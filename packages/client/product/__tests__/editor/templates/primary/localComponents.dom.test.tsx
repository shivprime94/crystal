import { expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WorkspaceCatalogContext } from '@/features/workspace-catalog';
import { WorkspaceDocumentsProvider } from '@/features/workspace-runtime/WorkspaceRuntimeProvider';
import { CanvasSessionProvider } from '@/features/editor/core/workspace/CanvasSessionContext';
import { WorkspaceDocProvider } from '@/features/editor/core/workspace/WorkspaceDocContext';
import { WorkSpaceComponents } from '@/features/editor/templates/primary/WorkSpaceComponents';
import {
  createLocalWorkspaceCatalog,
  type WorkspaceDoc,
} from '@repo/workspace';
import { createNode, createInstanceNode } from '@repo/engine/nodes';
import { localLibraryFixture } from '../../../features/workspace-runtime/_library';
import {
  registerImportedWorkspace,
  type WorkspaceCatalogContextValue,
} from '@/features/workspace-catalog';
import { createWorkspaceDocumentService } from '@/features/workspace-runtime/workspaceDocumentService';
import { localComponentLibrary } from '@/features/editor/core/components/localComponentLibrary';
import { listDocumentComponents } from '@/features/editor/core/components/documentComponents';
import { wrapVariantInComponentSet } from '@/features/editor/core/operations/component-nodes/wrapVariantInComponentSet';
import { mainCanvasViewState } from '@/features/editor/core/engine/canvasStateBinding';
import { LocalPresenceProvider } from '@/features/editor/core/engine/localPresence';
import { createCanvasSession } from '@/features/editor/core/workspace/canvasSession';
import { attachSceneGraph } from '@/features/editor/core/stores/scene';

async function setup() {
  const lib = localLibraryFixture();
  const catalog = await createLocalWorkspaceCatalog({
    storage: lib.storage,
    values: lib.values,
    origin: lib.ref.origin,
    bootstrapUserId: lib.ref.origin.accountId,
    seedWorkspace: false,
  });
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
  const documents = createWorkspaceDocumentService({ localLibrary: lib.host });
  const controller = new AbortController();
  const opened = await documents.open(lib.ref, controller.signal);
  const doc = opened.doc;
  const session = createCanvasSession({
    descriptor: {
      viewId: 'main',
      paneId: 'main',
      resource: { kind: 'canvas', key: doc.id },
    },
    document: doc,
    signal: controller.signal,
    state: mainCanvasViewState,
    presence: new LocalPresenceProvider(),
  });
  const detach = attachSceneGraph(doc.getUserPages()[0]!.sceneGraph);
  mainCanvasViewState.viewportSize.getState().setSize(800, 600);
  const library = localComponentLibrary(session.binding, value, documents)!;
  const transform = { x: 0, y: 0, width: 120, height: 48, rotation: 0 };
  const icon = createNode('frame', { transform });
  const iconSet = wrapVariantInComponentSet(icon);
  iconSet.name = 'Arrow';
  const button = createNode('frame', { transform });
  const buttonSet = wrapVariantInComponentSet(button);
  buttonSet.name = 'Buttons/Next';
  const alternate = createNode('frame', {
    transform,
    componentVariant: { coordinates: {} },
  });
  const nested = createInstanceNode({
    componentSetId: iconSet.id,
    variantId: icon.id,
    transform,
  });
  const createSource = async (populate?: (doc: WorkspaceDoc) => void) => {
    const source = await registerImportedWorkspace({
      catalog,
      workspaceName: 'Design system',
      location: { kind: 'draft', userId: value.identity.userId },
      populate: async (sourceDoc) => {
        const page = sourceDoc.getUserPages()[0]!.sceneGraph;
        const definitions = sourceDoc.getPage(
          sourceDoc.ensureLibraryPage(),
        )!.sceneGraph;
        await sourceDoc.atomic('Source components', () => {
          definitions.addNode(iconSet);
          definitions.addNode(icon, iconSet.id);
          page.addNode(buttonSet);
          page.addNode(button, buttonSet.id);
          page.addNode(alternate, buttonSet.id);
          page.addNode(nested, button.id);
          populate?.(sourceDoc);
        });
      },
    });
    await source.dispose();
    return (await library.files()).find(
      (file) => file.id === source.workspaceId,
    )!.id;
  };
  return {
    value,
    doc,
    session,
    documents,
    library,
    controller,
    createSource,
    buttonSet,
    iconSet,
    nested,
    async close() {
      detach();
      mainCanvasViewState.selection.getState().setSelection([]);
      mainCanvasViewState.viewportSize.getState().setSize(0, 0);
      controller.abort();
      await opened.close();
      await documents.flush();
      await catalog.destroy();
    },
  };
}

it('opens the Shared browser on demand and inserts the chosen component', async () => {
  const f = await setup();
  const id = await f.createSource();
  const client = new QueryClient();
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={client}>
      <WorkspaceCatalogContext value={{ status: 'ready', value: f.value }}>
        <WorkspaceDocumentsProvider service={f.documents}>
          <WorkspaceDocProvider value={f.doc}>
            <CanvasSessionProvider value={f.session}>
              <WorkSpaceComponents rootName='Checkout' />
            </CanvasSessionProvider>
          </WorkspaceDocProvider>
        </WorkspaceDocumentsProvider>
      </WorkspaceCatalogContext>
    </QueryClientProvider>,
  );
  try {
    const open = vi.spyOn(f.documents, 'open');
    await user.click(
      screen.getByRole('button', { name: 'Browse local files…' }),
    );
    const choose = await screen.findByRole('combobox', { name: 'Source file' });
    expect(open).not.toHaveBeenCalled();
    await user.selectOptions(choose, id);
    const insert = await screen.findByRole('button', {
      name: 'Insert Buttons/Next',
    });
    await user.click(insert);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(listDocumentComponents(f.doc)).toHaveLength(2);
  } finally {
    view.unmount();
    client.clear();
    await f.close();
  }
});

it('inserts a fresh local component with all variants and nested definitions and undoes it in one step', async () => {
  const f = await setup();
  try {
    const bytes = new Uint8Array([1, 3, 5]);
    const id = await f.createSource((doc) => {
      doc.addImage('icon-image', bytes);
      const graph = doc.getLibraryPage()!.sceneGraph;
      const picture = createNode('rect', {
        transform: { x: 0, y: 0, width: 20, height: 20, rotation: 0 },
        fills: {
          fills: [
            {
              paint: {
                type: 'image',
                imageHash: 'icon-image',
                scaleMode: 'fill',
              },
              opacity: 1,
              visible: true,
            },
          ],
        },
      });
      graph.addNode(
        picture,
        f.iconSet.components.componentSet!.defaultVariantId,
      );
    });
    const source = await f.library.list(id, f.controller.signal);
    const entry = source.find((item) => item.name === 'Buttons/Next')!;
    expect(entry.variantCount).toBe(2);
    const instanceId = await f.library.insert(id, entry);
    const instance = f.session.binding.getGraph().getNode(instanceId)!;
    const components = listDocumentComponents(f.doc);
    expect(components).toHaveLength(2);
    const button = components.find((item) => item.name === 'Buttons/Next')!;
    const icon = components.find((item) => item.name === 'Arrow')!;
    expect(button.variantCount).toBe(2);
    expect(f.doc.getImage('icon-image')).toEqual(bytes);
    expect(button.componentSetId).not.toBe(f.buttonSet.id);
    expect(icon.componentSetId).not.toBe(f.iconSet.id);
    expect(instance.components.instance).toMatchObject({
      componentSetId: button.componentSetId,
      variantId: button.defaultVariantId,
    });
    const children = f.doc
      .getLibraryPage()!
      .sceneGraph.getDescendants(button.defaultVariantId);
    expect(children[0]?.components.instance).toMatchObject({
      componentSetId: icon.componentSetId,
      variantId: icon.defaultVariantId,
    });
    expect(
      (await f.library.list(id, f.controller.signal)).map(
        (component) => component.componentSetId,
      ),
    ).toEqual(source.map((component) => component.componentSetId));
    await f.doc.undo.undo();
    expect(listDocumentComponents(f.doc)).toHaveLength(0);
    expect(f.session.binding.getGraph().getNode(instanceId)).toBeUndefined();
  } finally {
    await f.close();
  }
});

it('refuses linked tokens instead of dropping their bindings', async () => {
  const f = await setup();
  try {
    const id = await f.createSource((source) => {
      source
        .getUserPages()[0]!
        .sceneGraph.updateComponent(f.nested.id, 'valueSources', {
          sources: { 'transform:width': { source: '{spacing}' } },
        });
    });
    const source = await f.library.list(id, f.controller.signal);
    const entry = source.find((item) => item.name === 'Buttons/Next')!;
    await expect(f.library.insert(id, entry)).rejects.toThrow(
      'file-specific styles',
    );
    expect(f.doc.getLibraryPage()).toBeUndefined();
  } finally {
    await f.close();
  }
});

it('refuses missing component definitions before adding any library content', async () => {
  const f = await setup();
  try {
    const id = await f.createSource((source) => {
      source
        .getUserPages()[0]!
        .sceneGraph.updateComponent(f.nested.id, 'instance', {
          componentSetId: 'missing',
        });
    });
    const source = await f.library.list(id, f.controller.signal);
    const entry = source.find((item) => item.name === 'Buttons/Next')!;
    await expect(f.library.insert(id, entry)).rejects.toThrow('Missing');
    expect(f.doc.getLibraryPage()).toBeUndefined();
    expect(f.session.binding.getGraph().getAllNodes().size).toBe(0);
  } finally {
    await f.close();
  }
});

it('refuses another library’s catalog and never opens files outside the visible catalog', async () => {
  const f = await setup();
  try {
    const other = localLibraryFixture();
    expect(
      localComponentLibrary(
        f.session.binding,
        { ...f.value, origin: other.ref.origin },
        f.documents,
      ),
    ).toBeNull();
    const id = await f.createSource();
    const open = vi.spyOn(f.documents, 'open');
    await f.value.catalog.trashWorkspace(
      id,
      f.value.identity.userId,
      Date.now(),
    );
    await expect(f.library.list(id, f.controller.signal)).rejects.toThrow(
      'unavailable',
    );
    expect(open).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
