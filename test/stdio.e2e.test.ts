import { expect, test } from 'bun:test';
import path from 'node:path';

import { Client as ModernClient } from '@modelcontextprotocol/client';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';
import { StdioClientTransport as ModernStdioTransport } from '@modelcontextprotocol/client/stdio';
import { Client as LegacyClient } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport as LegacyStdioTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

import { MODERN_PROTOCOL_VERSION, rawRequest, tasksClientExtension } from './helpers/clients';

const serverParams = {
  command: process.execPath,
  args: [path.join(import.meta.dir, '..', 'index.ts'), '--stdio'],
};

test('2025-era client (v1 SDK) is served over stdio with inline results and skills', async () => {
  const client = new LegacyClient({ name: 'legacy-e2e', version: '0.0.0' });
  await client.connect(new LegacyStdioTransport(serverParams));
  try {
    const png = await client.callTool({
      name: 'render_scad_png',
      arguments: { scadCode: 'cube(10);', width: 64, height: 48 },
    });
    expect(png.isError).toBeFalsy();
    expect(png.content).toEqual([expect.objectContaining({ type: 'image' })]);

    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toContain('skill://openscad-iterative-modeling/SKILL.md');
  } finally {
    await client.close();
  }
}, 30_000);

test('2026-07-28 client negotiates over stdio and runs a render as a task', async () => {
  const client = new ModernClient(
    { name: 'modern-e2e', version: '0.0.0' },
    { versionNegotiation: { mode: 'auto' }, extensions: [tasksClientExtension] }
  );
  await client.connect(new ModernStdioTransport(serverParams));
  try {
    expect(client.getNegotiatedProtocolVersion()).toBe(MODERN_PROTOCOL_VERSION);

    const skills = await new SkillsClient(client).list();
    expect(skills.skills.map((s) => s.frontmatter.name)).toEqual(['openscad-iterative-modeling']);

    const handle = await rawRequest(client, 'tools/call', {
      name: 'render_scad_png',
      arguments: { scadCode: 'cube(10);', width: 64, height: 48 },
    });
    expect(handle.resultType).toBe('task');

    let task = handle;
    while (task.status === 'working') {
      await Bun.sleep(50);
      task = await rawRequest(client, 'tasks/get', { taskId: handle.taskId });
    }
    expect(task.status).toBe('completed');
    expect((task.result as { content: Array<{ type: string }> }).content[0]?.type).toBe('image');
  } finally {
    await client.close();
  }
}, 30_000);
