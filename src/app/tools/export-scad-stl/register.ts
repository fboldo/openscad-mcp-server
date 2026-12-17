import { asRenderTool } from '@/app/tool-utils';
import { EmbeddedResourceSchema } from '@modelcontextprotocol/core';
import type { McpServer } from '@modelcontextprotocol/server';
import { exportScadStlTool } from './tool';
import { ExportScadStlToolInputSchema } from './type';

export const registerExportScadStlTool = (server: McpServer) => {
  server.registerTool(
    'export_scad_stl',
    {
      title: 'Export OpenSCAD source to an STL',
      description:
        'Export OpenSCAD (SCAD) source code into an STL and return it as an embedded resource blob. Runs as a task for clients that support the MCP Tasks extension.',
      inputSchema: ExportScadStlToolInputSchema,
      outputSchema: EmbeddedResourceSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    asRenderTool(exportScadStlTool)
  );
};
