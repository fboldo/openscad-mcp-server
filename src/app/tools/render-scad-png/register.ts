import { asRenderTool } from '@/app/tool-utils';
import { ImageContentSchema } from '@modelcontextprotocol/core';
import type { McpServer } from '@modelcontextprotocol/server';
import { renderScadPngTool } from './tool';
import { RenderScadPngToolInputSchema } from './type';

export const registerRenderScadPngTool = (server: McpServer) => {
  server.registerTool(
    'render_scad_png',
    {
      title: 'Render OpenSCAD source to a PNG image',
      description:
        'Render OpenSCAD (SCAD) source code into a PNG preview image. Provide the SCAD text in `scadCode` and optionally set `width`/`height` (pixels). Optional camera control is available via `cameraPreset` (named preset) or `cameraPosition` ({x,y,z}). Runs as a task for clients that support the MCP Tasks extension.',
      inputSchema: RenderScadPngToolInputSchema,
      outputSchema: ImageContentSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    asRenderTool(renderScadPngTool)
  );
};
