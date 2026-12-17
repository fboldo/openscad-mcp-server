import { afterEach, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';
import { isCreateTaskResultV2, isDetailedTaskV2 } from '@modelcontextprotocol/ext-tasks/core/v2';

import { clearTasks } from '../src/app/tasks';
import { connectModernHttpClient, rawRequest } from './helpers/clients';

const scadCode = await readFile(path.join(import.meta.dir, 'fixtures', 'cube.scad'), 'utf8');

afterEach(() => clearTasks());

const pollUntilTerminal = async (
  client: Awaited<ReturnType<typeof connectModernHttpClient>>,
  taskId: string,
  timeoutMs = 30_000
) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const task = await rawRequest(client, 'tasks/get', { taskId });
    expect(isDetailedTaskV2(task)).toBe(true);
    if (task.status !== 'working') return task;
    await Bun.sleep(50);
  }
  throw new Error(`Task ${taskId} did not finish within ${timeoutMs}ms`);
};

test('2026-07-28 client without the Tasks extension gets inline results', async () => {
  const client = await connectModernHttpClient();
  try {
    const result = await client.callTool({
      name: 'render_scad_png',
      arguments: { scadCode, width: 128, height: 96 },
    });
    expect(result.isError).toBeFalsy();
    expect(result.content).toEqual([
      expect.objectContaining({ type: 'image', mimeType: 'image/png' }),
    ]);
  } finally {
    await client.close();
  }
}, 30_000);

test('2026-07-28 client with the Tasks extension gets a task handle and polls the result', async () => {
  const client = await connectModernHttpClient({ tasks: true });
  try {
    const handle = await rawRequest(client, 'tools/call', {
      name: 'export_scad_stl',
      arguments: { scadCode, filename: 'cube.stl' },
    });
    expect(isCreateTaskResultV2(handle)).toBe(true);
    expect(handle.resultType).toBe('task');
    expect(handle.status).toBe('working');

    const task = await pollUntilTerminal(client, handle.taskId as string);
    expect(task.status).toBe('completed');
    const result = task.result as { content: Array<{ type: string; resource?: { uri: string } }> };
    expect(result.content[0]?.type).toBe('resource');
    expect(result.content[0]?.resource?.uri).toBe('file://cube.stl');
  } finally {
    await client.close();
  }
}, 30_000);

test('a task that renders invalid SCAD completes with an error result', async () => {
  const client = await connectModernHttpClient({ tasks: true });
  try {
    const handle = await rawRequest(client, 'tools/call', {
      name: 'export_scad_stl',
      arguments: { scadCode: 'invalid scad code' },
    });
    const task = await pollUntilTerminal(client, handle.taskId as string);
    expect(task.status).toBe('completed');
    expect((task.result as { isError?: boolean }).isError).toBe(true);
  } finally {
    await client.close();
  }
}, 30_000);

test('tasks/cancel stops a running render', async () => {
  const client = await connectModernHttpClient({ tasks: true });
  try {
    const handle = await rawRequest(client, 'tools/call', {
      name: 'render_scad_png',
      arguments: { scadCode: 'sphere(r = 10, $fn = 400);' },
    });
    await rawRequest(client, 'tasks/cancel', { taskId: handle.taskId });

    const task = await rawRequest(client, 'tasks/get', { taskId: handle.taskId });
    expect(task.status).toBe('cancelled');
    expect(task.result).toBeUndefined();
  } finally {
    await client.close();
  }
}, 30_000);

test('tasks/get rejects an unknown task id', async () => {
  const client = await connectModernHttpClient({ tasks: true });
  try {
    await expect(rawRequest(client, 'tasks/get', { taskId: 'nope' })).rejects.toThrow(
      /Unknown task/
    );
  } finally {
    await client.close();
  }
});

test('the iterative modeling skill is served through the Skills extension', async () => {
  const client = await connectModernHttpClient();
  try {
    const skills = new SkillsClient(client);
    expect(skills.supported).toBe(true);

    const listing = await skills.list();
    expect(listing.invalid).toEqual([]);
    const skill = listing.skills.find((s) => s.frontmatter.name === 'openscad-iterative-modeling');
    expect(skill).toBeDefined();

    const file = await skills.read(skill!);
    expect(file.verified).toBe(true);
    expect(file.text).toContain('render_scad_png');
  } finally {
    await client.close();
  }
});
