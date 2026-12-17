import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { type ServerFactory } from '../server';

/**
 * Serves MCP over stdio. The client's first message picks the protocol era
 * (2026-07-28 `server/discover`, or a 2025-era `initialize`) and one server
 * from the factory is pinned to the connection.
 */
export const startStdioServer = async (createServer: ServerFactory): Promise<void> => {
  serveStdio(createServer, {
    onerror: (error) => {
      console.error('Transport error:', error);
      process.exitCode = 1;
    },
  });
};
