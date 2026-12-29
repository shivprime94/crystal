import { useMutation } from '@tanstack/react-query';
import type { WorkspaceDoc } from '@repo/workspace';
import {
  useCatalogNavigation,
  useOptionalWorkspaceCatalog,
  useWorkspaceCatalog,
  useWorkspaceCatalogResourceCache,
  useWorkspaceCatalogResourceQuery,
  useWorkspaceImport,
} from '@/features/workspace-catalog';
import {
  localVersionHistory,
  type LocalVersionHistory,
} from './localVersionHistory';

export function useLocalVersionHistory(doc: WorkspaceDoc) {
  const context = useOptionalWorkspaceCatalog();
  return context?.origin?.kind === 'local' && !context.hosted
    ? localVersionHistory(doc, context.catalog)
    : null;
}

export function useLocalVersions(history: LocalVersionHistory) {
  const { identity, mutationOptions } = useWorkspaceCatalog();
  const cache = useWorkspaceCatalogResourceCache();
  const { navigate } = useCatalogNavigation();
  const key = ['local-versions', history.key];
  const versions = useWorkspaceCatalogResourceQuery({
    key,
    queryFn: history.list,
    staleTime: 0,
    gcTime: 0,
    networkMode: 'always',
  });
  const save = useMutation({
    ...mutationOptions,
    mutationFn: history.save,
    onSuccess: () => cache.invalidate(key),
  });
  const restore = useWorkspaceImport({
    location: { kind: 'draft', userId: identity.userId },
    importer: history.restore,
    disabled: save.isPending,
    onImported: (workspaceId) => navigate({ screen: 'editor', workspaceId }),
  });
  return {
    versions,
    save,
    restore,
    restoreCopy(id: string) {
      const attempt = restore.begin();
      if (attempt) void restore.run(attempt, id);
    },
  };
}
