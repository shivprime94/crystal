import { describe, expect, it } from 'vitest';
import { serializeTokenStore } from '@repo/engine/tokens';
import { WorkspaceTesting } from '@repo/workspace/testing';
import {
  readTokenFile,
  previewTokenImport,
  commitTokenImport,
} from '@/features/tokens/shared/operations/importExport';
import { variableFigFile } from '../figma-import/_variableFigFile';
import { currentLayoutFigFile } from '../figma-import/_currentLayoutFigFile';
import { parseFigFile } from '@/features/figma-import/parseFigFile';
import { convertColorVariables } from '@/features/figma-import/convertColorVariables';

describe('Figma color variable import', () => {
  it('previews a binary archive and merges its modes, colors and local aliases in one edit', async () => {
    const doc = await WorkspaceTesting.open({
      workspaceId: crypto.randomUUID(),
    });
    try {
      const read = await readTokenFile(variableFigFile());
      if (!read.ok) throw new Error(read.error);
      const preview = previewTokenImport(doc, read.file);
      expect(preview.append).toEqual({ ok: true });
      expect(preview.counts).toEqual({ tokens: 4, sets: 2, themeGroups: 1 });
      expect(preview.notices.join(' ')).toMatch(/color/i);
      expect(doc.tokenStore.getSetOrder()).toHaveLength(0);
      const before = doc.undo.undoStackLength;
      expect(await commitTokenImport(doc, read.file, 'append')).toEqual({
        ok: true,
      });
      expect(doc.undo.undoStackLength).toBe(before + 1);
      const data = serializeTokenStore(doc.tokenStore);
      const [light, dark] = data.tokenSetOrder;
      expect(data.tokenSets[light!]!.name).toBe('Brand/Light');
      expect(data.tokenSetStatuses[light!]).toBe('enabled');
      expect(data.tokenSetStatuses[dark!]).toBe('disabled');
      const tokens = Object.values(data.tokens);
      expect(tokens).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: 'Brand.UI.Accent',
            tokenSetId: light,
            value: { type: 'color', source: '#ff000080' },
          }),
          expect.objectContaining({
            path: 'Brand.UI.Accent',
            tokenSetId: dark,
            value: { type: 'color', source: '#0000ffff' },
          }),
          expect.objectContaining({
            path: 'Brand.Link',
            value: { type: 'color', source: '{Brand.UI.Accent}' },
          }),
        ]),
      );
      const group = Object.values(data.themeGroups)[0]!;
      expect(doc.tokenStore.resolve('Brand.Link')).toMatchObject({
        kind: 'Resolved',
        value: { r: 1, b: 0 },
      });
      doc.tokenStore.setActiveTokenTheme(group.id, group.themeIds[1]!);
      expect(doc.tokenStore.getTokenSetStatus(light!)).toBe('disabled');
      expect(doc.tokenStore.getTokenSetStatus(dark!)).toBe('enabled');
      expect(doc.tokenStore.resolve('Brand.Link')).toMatchObject({
        kind: 'Resolved',
        value: { r: 0, b: 1 },
      });
    } finally {
      await doc.destroy();
    }
  });
  it('skips unresolved external aliases and preserves local values', async () => {
    const { nodeChanges } = await parseFigFile(variableFigFile());
    const alias = nodeChanges.find((n) => n.name === 'Link')!;
    alias.variableDataValues = {
      entries: [
        {
          modeID: { sessionID: 1, localID: 10 },
          variableData: { value: { alias: { assetRef: { key: 'unknown' } } } },
        },
      ],
    };
    const { input, skipped } = convertColorVariables(nodeChanges);
    expect(skipped).toBe(true);
    expect(Object.values(input.tokens).map((t) => t.path)).toEqual([
      'Brand.UI.Accent',
      'Brand.UI.Accent',
    ]);
  });

  it('refuses empty or damaged designs before offering Replace', async () => {
    expect(await readTokenFile(currentLayoutFigFile())).toMatchObject({
      ok: false,
      error: expect.stringMatching(/no local color/i),
    });
    expect(
      await readTokenFile(new File(['oops'], 'invalid.FIG')),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining('invalid.FIG'),
    });
  });
});
