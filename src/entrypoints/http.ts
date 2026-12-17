import { serve } from '@hono/node-server';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { type ServerFactory } from '../server';

/**
 * Creates the Hono app serving the MCP endpoint.
 *
 * `createMcpHandler` serves 2026-07-28 requests from a fresh server per request
 * and falls back to stateless serving for 2025-era clients, so both eras share
 * one factory and one endpoint.
 */
export const createHttpApp = (createServer: ServerFactory) => {
  const app = new Hono();
  const handler = createMcpHandler(createServer);

  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowHeaders: [
        'Content-Type',
        'mcp-session-id',
        'Last-Event-ID',
        'mcp-protocol-version',
        'mcp-method',
        'mcp-name',
      ],
      exposeHeaders: ['mcp-session-id', 'mcp-protocol-version'],
    })
  );

  app.get('/health', (c) => c.json({ status: 'ok' }));

  app.all('/mcp', (c) => handler.fetch(c.req.raw));

  return app;
};

export const createHttpServer = async (createServer: ServerFactory) => {
  const app = createHttpApp(createServer);

  const PORT = process.env.MCP_PORT ? Number.parseInt(process.env.MCP_PORT, 10) : 3000;

  console.log(`Starting Hono MCP server on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
  console.log(`MCP endpoint: http://localhost:${PORT}/mcp`);

  serve({
    fetch: app.fetch,
    port: PORT,
  });
};
