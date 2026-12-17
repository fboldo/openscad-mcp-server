import { runRenderJob } from '@/infra/render-runner';
import type { RenderToolOptions } from '@/app/tool-utils';
import type { ExportScadStlToolInput, ExportScadStlToolOutput } from './type';

export const exportScadStlTool = async (
  { filename = 'model.stl', scadCode }: ExportScadStlToolInput,
  { signal }: RenderToolOptions = {}
): Promise<ExportScadStlToolOutput> => {
  const result = await runRenderJob({ kind: 'stl', scadCode }, { signal });
  if (result.kind !== 'stl') throw new Error('Unexpected render result');

  const assignedFilename = filename.endsWith('.stl') ? filename : `${filename}.stl`;

  return {
    type: 'resource',
    resource: {
      uri: `file://${assignedFilename}`,
      mimeType: 'model/stl',
      blob: Buffer.from(result.stl).toString('base64'),
    },
  };
};
