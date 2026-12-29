import { defineBackgroundTask } from '@/shared/background/backgroundTask';
import type { ClassifiedTokenFile } from '@/features/tokens/shared/domain/tokenFileFormats';
import { parseFigFile } from '../parseFigFile';
import { FigImportError } from '../FigImportError';
import { convertColorVariables } from '../convertColorVariables';

export const readFigVariablesTask = defineBackgroundTask<
  ArrayBuffer,
  ClassifiedTokenFile
>({
  name: 'figma-import/read-color-variables',
  async run(bytes) {
    try {
      const { nodeChanges } = await parseFigFile(bytes);
      const { input, skipped } = convertColorVariables(nodeChanges);
      if (input.tokenSetOrder.length === 0)
        return {
          output: {
            ok: false,
            error:
              'This design has no local color variables that Crystal can import.',
          },
        };
      const notices = [
        'Only local color variables are imported. Each mode becomes a token set. Layer bindings are excluded.',
      ];
      if (skipped)
        notices.push(
          'Some color values were missing, duplicated or referenced unavailable variables.',
        );
      return {
        output: { ok: true, kind: 'figma', format: 'native', input, notices },
      };
    } catch (error) {
      if (error instanceof FigImportError)
        return { output: { ok: false, error: error.userMessage } };
      throw error;
    }
  },
});
