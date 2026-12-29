import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { WorkspaceDoc } from '@repo/workspace';
import {
  useOptionalWorkspaceCatalog,
  useWorkspaceCatalogResourceQuery,
} from '@/features/workspace-catalog';
import { useOptionalWorkspaceDocumentService } from '@/features/workspace-runtime/WorkspaceRuntimeProvider';
import {
  localComponentLibrary,
  type LocalComponentLibrary,
} from '../components/localComponentLibrary';
import type { DocumentComponentEntry } from '../components/documentComponents';
import { useSharedInspectorSession } from './useSharedInspectorSession';
import { useWorkspaceEditable } from './useWorkspaceEditable';

export function useLocalComponentLibrary(doc: WorkspaceDoc) {
  const context = useOptionalWorkspaceCatalog();
  const documents = useOptionalWorkspaceDocumentService();
  const canvas = useSharedInspectorSession();
  const editable = useWorkspaceEditable(doc);
  return editable &&
    canvas?.document === doc &&
    documents &&
    context?.origin?.kind === 'local'
    ? localComponentLibrary(canvas.binding, context, documents)
    : null;
}

export function useLocalComponents(
  library: LocalComponentLibrary,
  onClose: () => void,
) {
  const [selected, setSelected] = useState('');
  const options = {
    networkMode: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: false,
  } as const;
  const files = useWorkspaceCatalogResourceQuery({
    ...options,
    key: ['component-files', library.key],
    queryFn: library.files,
  });
  const file = files.data?.find((item) => item.id === selected);
  const components = useWorkspaceCatalogResourceQuery({
    ...options,
    key: ['local-components', library.key, file?.id],
    enabled: !!file,
    queryFn: ({ signal }) => library.list(file!.id, signal),
  });
  const insert = useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: (entry: DocumentComponentEntry) =>
      library.insert(file!.id, entry),
    onSuccess: onClose,
  });
  return {
    files,
    file,
    components,
    insert,
    select(id: string) {
      setSelected(id);
      insert.reset();
    },
  };
}
