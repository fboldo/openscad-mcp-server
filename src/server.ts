import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import type { McpServerFactory } from '@modelcontextprotocol/server';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import { createTasksExtension } from './app/tasks';
import { registerExportScadStlTool } from './app/tools/export-scad-stl/register';
import { registerRenderScadPngTool } from './app/tools/render-scad-png/register';

/** Renders can take seconds; clients that support Tasks get them as tasks. */
const tasksExtension = createTasksExtension({
  render_scad_png: 'Rendering PNG',
  export_scad_stl: 'Rendering STL',
});

export type ProtocolEra = 'legacy' | 'modern';

/**
 * The skills shipped with the package. `skills/` sits one level above both
 * `src/server.ts` (development) and `dist/index.mjs` (published build).
 */
export const SKILLS_DIR = fileURLToPath(new URL('../skills', import.meta.url));

// Skills are static per release, so the catalog is built once per process and
// attached to every server instance (one per HTTP request on 2026-07-28).
let skillCatalog: ReturnType<typeof loadSkills> | undefined;
const getSkillCatalog = () => (skillCatalog ??= loadSkills(SKILLS_DIR, { strict: true }));

/**
 * Creates a new MCP server instance with its tools, skills and extensions.
 *
 * @param era - `modern` serves the 2026-07-28 revision (adds the Tasks
 *   extension), `legacy` serves 2025-era clients.
 */
export async function createServer({ era }: { era: ProtocolEra } = { era: 'legacy' }) {
  const server = new McpServer(
    {
      name: 'OpenSCAD MCP Server',
      version: '1.0.0',
    },
    {
      // Tasks only exists as an extension on 2026-07-28.
      extensions: era === 'modern' ? [tasksExtension] : [],
      instructions:
        'Render OpenSCAD code to PNG previews (render_scad_png) and STL meshes (export_scad_stl). ' +
        'For an iterative SCAD → PNG → critique → refine workflow, read the openscad-iterative-modeling skill.',
    }
  );

  registerRenderScadPngTool(server);
  registerExportScadStlTool(server);

  (await getSkillCatalog()).attach(server);

  return server;
}

export type ServerFactory = McpServerFactory;

export const serverFactory: ServerFactory = ({ era }) => createServer({ era });
