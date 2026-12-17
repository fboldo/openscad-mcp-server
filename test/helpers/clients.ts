import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { z } from 'zod';

import { createHttpApp } from '../../src/entrypoints/http';
import { TASKS_EXTENSION_ID } from '../../src/app/tasks';
import { serverFactory } from '../../src/server';

export const MODERN_PROTOCOL_VERSION = '2026-07-28';

/** A client-side declaration of the Tasks extension that accepts task handles. */
export const tasksClientExtension = {
  id: TASKS_EXTENSION_ID,
  setup(ctx: { acceptResultType(method: string, resultType: string): void }) {
    ctx.acceptResultType('tools/call', 'task');
  },
} as const;

/** Connects a 2026-07-28 client to an in-process HTTP app. */
export const connectModernHttpClient = async ({ tasks = false } = {}) => {
  const app = createHttpApp(serverFactory);
  const client = new Client(
    { name: 'modern-test', version: '0.0.0' },
    {
      versionNegotiation: { mode: { pin: MODERN_PROTOCOL_VERSION } },
      ...(tasks && { extensions: [tasksClientExtension] }),
    }
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      fetch: async (input, init) => app.fetch(new Request(input.toString(), init)),
    })
  );
  return client;
};

const AnyResult = z.looseObject({});

/** Sends a raw request and returns the untyped result (for extension methods). */
export const rawRequest = (client: Client, method: string, params: Record<string, unknown>) =>
  client.request({ method, params } as never, AnyResult) as Promise<Record<string, unknown>>;
