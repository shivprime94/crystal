import { rgbaToHex8 } from '@repo/paint';
import { generateId } from '@repo/shared';
import type {
  PersistedToken,
  PersistedTokenSet,
  PersistedTokenTheme,
  PersistedTokenThemeGroup,
  SerializedTokenStoreV1,
  TokenSetStatus,
} from '@repo/engine/tokens';
import type { FigmaColor, FigmaGUID, FigmaNodeChange } from './parseFigFile';
import { guidKey } from './resolveInstances';

interface Reference {
  guid?: FigmaGUID;
  assetRef?: { key?: string };
}
interface ColorValue {
  colorValue?: FigmaColor;
  alias?: Reference;
}
interface VariableRecord extends FigmaNodeChange {
  key?: string;
  variableSetID?: Reference;
  variableResolvedType?: string;
  variableSetModes?: { id: FigmaGUID; name: string; sortPosition?: string }[];
  variableDataValues?: {
    entries?: { modeID: FigmaGUID; variableData?: { value?: ColorValue } }[];
  };
}

interface Mode {
  name: string;
  colors: Map<string, ColorValue>;
}
interface Collection {
  name: string;
  modes: Map<string, Mode>;
}

function referenceIndex<T>() {
  const index = new Map<string, T>();
  return {
    add(node: VariableRecord, value: T) {
      const id = guidKey(node.guid);
      if (id) index.set(id, value);
      if (node.key) index.set('key:' + node.key, value);
    },
    get(ref?: Reference) {
      const id = guidKey(ref?.guid);
      return (
        (id ? index.get(id) : undefined) ??
        (ref?.assetRef?.key ? index.get('key:' + ref.assetRef.key) : undefined)
      );
    },
  };
}

export function convertColorVariables(nodes: readonly VariableRecord[]) {
  const collections: Collection[] = [];
  const sets = referenceIndex<Collection>();
  const paths = referenceIndex<string>();
  const local = (n: VariableRecord) =>
    !n.sourceLibraryKey && !n.isSoftDeletedStyle && n.phase !== 'REMOVED';
  let skipped = false;
  for (const node of nodes) {
    if (
      node.type !== 'VARIABLE_SET' ||
      !local(node) ||
      !node.name ||
      !Array.isArray(node.variableSetModes)
    )
      continue;
    const modes = new Map<string, Mode>();
    const ordered = [...node.variableSetModes].sort((a, b) => {
      const x = a.sortPosition ?? '',
        y = b.sortPosition ?? '';
      return x < y ? -1 : x > y ? 1 : 0;
    });
    for (const mode of ordered) {
      const key = guidKey(mode.id);
      if (key && mode.name)
        modes.set(key, { name: mode.name, colors: new Map() });
    }
    const collection = { name: node.name, modes };
    collections.push(collection);
    sets.add(node, collection);
  }
  for (const node of nodes) {
    if (
      node.type !== 'VARIABLE' ||
      !local(node) ||
      node.variableResolvedType !== 'COLOR'
    )
      continue;
    const set = sets.get(node.variableSetID);
    const entries = node.variableDataValues?.entries;
    if (!set || !node.name || !Array.isArray(entries)) {
      skipped = true;
      continue;
    }
    const path = [set.name, node.name]
      .join('/')
      .split('/')
      .map((p) => p.trim())
      .join('.');
    if (/[{}\\]/.test(path)) {
      skipped = true;
      continue;
    }
    paths.add(node, path);
    for (const entry of entries) {
      const mode = set.modes.get(guidKey(entry.modeID) ?? '');
      const value = entry.variableData?.value;
      if (!mode || !value || mode.colors.has(path)) {
        skipped = true;
        continue;
      }
      mode.colors.set(path, value);
    }
  }
  const tokens: Record<string, PersistedToken> = {};
  const tokenSets: Record<string, PersistedTokenSet> = {};
  const themes: Record<string, PersistedTokenTheme> = {};
  const themeGroups: Record<string, PersistedTokenThemeGroup> = {};
  const tokenSetOrder: string[] = [];
  const tokenSetStatuses: Record<string, TokenSetStatus> = {};
  for (const collection of collections) {
    const group = generateId();
    const themeIds: string[] = [];
    for (const mode of collection.modes.values()) {
      const set = generateId();
      for (const [path, value] of mode.colors) {
        const color = value.colorValue;
        const alias = paths.get(value.alias);
        let source: string;
        if (
          color &&
          [color.r, color.g, color.b, color.a].every(Number.isFinite)
        )
          source = rgbaToHex8(color);
        else if (alias && alias !== path) source = '{' + alias + '}';
        else {
          skipped = true;
          continue;
        }
        const id = generateId();
        tokens[id] = {
          id,
          tokenSetId: set,
          path,
          type: 'color',
          value: { type: 'color', source },
        };
        tokenSets[set] ??= { id: set, name: collection.name + '/' + mode.name };
      }
      if (!tokenSets[set]) continue;
      tokenSetOrder.push(set);
      tokenSetStatuses[set] = themeIds.length === 0 ? 'enabled' : 'disabled';
      const theme = generateId();
      themes[theme] = {
        id: theme,
        name: mode.name,
        themeGroupId: group,
        tokenSetStatuses: { [set]: 'enabled' },
      };
      themeIds.push(theme);
    }
    if (themeIds.length)
      themeGroups[group] = { id: group, name: collection.name, themeIds };
  }
  const input: SerializedTokenStoreV1 = {
    kind: 'crystal-token-store',
    schemaVersion: 1,
    tokens,
    tokenSets,
    tokenSetOrder,
    tokenSetStatuses,
    themes,
    themeGroups,
    activeThemes: {},
  };
  return { input, skipped };
}
