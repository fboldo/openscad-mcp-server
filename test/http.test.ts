import { expect, test } from 'bun:test';

import { createHttpApp } from '../src/entrypoints/http';
import { serverFactory } from '../src/server';

const mcpRequest = (body: unknown) =>
  new Request('http://localhost/mcp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-06-18',
    },
    body: JSON.stringify(body),
  });

/** Reads a JSON-RPC response sent either as JSON or as a single SSE message. */
const readJsonRpc = async (res: Response): Promise<any> => {
  const text = await res.text();
  if (!res.headers.get('content-type')?.includes('text/event-stream')) return JSON.parse(text);
  const data = text
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .find(Boolean);
  return JSON.parse(data ?? 'null');
};

test('http transport serves 2025-era clients statelessly across requests', async () => {
  const app = createHttpApp(serverFactory);

  const initialize = await app.fetch(
    mcpRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '0.0.0' },
      },
    })
  );
  expect(initialize.status).toBe(200);
  const init = await readJsonRpc(initialize);
  expect(init.result.serverInfo.name).toBe('OpenSCAD MCP Server');
  // Tasks is a 2026-07-28 extension; Skills is served on both eras.
  expect(Object.keys(init.result.capabilities.extensions ?? {})).toEqual([
    'io.modelcontextprotocol/skills',
  ]);

  const listTools = await app.fetch(mcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' }));
  expect(listTools.status).toBe(200);
  const toolNames = (await readJsonRpc(listTools)).result.tools.map(
    (t: { name: string }) => t.name
  );
  expect(toolNames).toContain('render_scad_png');
  expect(toolNames).toContain('export_scad_stl');

  const listSkills = await app.fetch(mcpRequest({ jsonrpc: '2.0', id: 3, method: 'skills/list' }));
  const skillUris = (await readJsonRpc(listSkills)).result.skills.map(
    (s: { uri: string }) => s.uri
  );
  expect(skillUris).toEqual(['skill://openscad-iterative-modeling/SKILL.md']);
});
