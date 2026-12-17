import type { CallToolResult, ContentBlock, ServerContext } from '@modelcontextprotocol/server';

export interface RenderToolOptions {
  /** Aborts the render (client cancellation, task cancellation or disconnect). */
  signal?: AbortSignal;
}

export type StructuredToolResult<Structured, Block extends ContentBlock = ContentBlock> =
  | (Omit<CallToolResult, 'content' | 'structuredContent'> & {
      content: Block[];
      structuredContent: Structured;
    })
  | Pick<CallToolResult, 'isError' | 'content'>;

export const createSingleBlockResult = <Block extends ContentBlock>(
  block: Block
): StructuredToolResult<Block, Block> => {
  return {
    content: [block],
    structuredContent: block,
  };
};

const formatUnknownError = (error: unknown): string => {
  if (error instanceof Error) {
    if (typeof error.message === 'string' && error.message.trim().length > 0) return error.message;
    return error.name || 'Error';
  }

  if (typeof error === 'string' && error.trim().length > 0) return error;

  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim().length > 0) return message;
  }

  try {
    const json = JSON.stringify(error);
    if (typeof json === 'string' && json !== undefined) return json;
  } catch {
    // ignore
  }

  return 'Unknown error';
};

/**
 * Higher-order function that wraps a tool function to automatically format its output into a structured tool result with a single content block.
 * If the wrapped function throws an error, it catches it and returns a structured tool result with an error message.
 * @param fn The tool function to wrap.
 * @returns A new function that wraps the original tool function and returns a structured tool result.
 */
export const asTool = <Output extends ContentBlock, Args extends unknown[]>(
  fn: (...args: Args) => Promise<Output>
): ((...args: Args) => Promise<StructuredToolResult<Output>>) => {
  return async (...args: Args) => {
    try {
      const result = await fn(...args);
      return createSingleBlockResult(result);
    } catch (error) {
      return {
        content: [
          {
            type: 'text',
            text: `Operation failed: ${formatUnknownError(error)}`,
          },
        ],
        isError: true,
      };
    }
  };
};

/**
 * Adapts a render tool to an MCP tool handler, wiring the request's abort
 * signal (client cancellation, disconnect, or `tasks/cancel` when the call runs
 * as a task) into the render.
 */
export const asRenderTool = <Input, Output extends ContentBlock>(
  fn: (input: Input, options: RenderToolOptions) => Promise<Output>
) => {
  const tool = asTool(fn);
  return async (input: Input, ctx: ServerContext): Promise<CallToolResult> =>
    (await tool(input, { signal: ctx.mcpReq.signal })) as CallToolResult;
};
