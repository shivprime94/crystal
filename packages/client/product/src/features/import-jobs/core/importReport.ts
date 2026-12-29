import type { ImportWarning } from '@repo/engine/import';
import type { WorkspaceDoc } from '@repo/workspace';

export interface ImportReport {
  readonly warnings: readonly ImportWarning[];
  readonly categories: ReadonlyMap<string, readonly ImportWarning[]>;
}

const reports = new WeakMap<WorkspaceDoc, ImportReport>();

export function attachImportReport(
  doc: WorkspaceDoc,
  warnings: readonly ImportWarning[],
) {
  if (!warnings.length) return;
  const categories = new Map<string, ImportWarning[]>();
  for (const warning of warnings) {
    const group = categories.get(warning.feature);
    if (group) group.push(warning);
    else categories.set(warning.feature, [warning]);
  }
  reports.set(doc, { warnings, categories });
}

export function importReport(doc: WorkspaceDoc) {
  return reports.get(doc);
}
