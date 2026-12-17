import { randomUUID } from 'node:crypto';
import {
  CLIENT_CAPABILITIES_META_KEY,
  MissingRequiredClientCapabilityError,
  ProtocolError,
  ProtocolErrorCode,
  type CallToolResult,
  type JSONRPCRequest,
  type ServerContext,
  type ServerExtension,
} from '@modelcontextprotocol/server';
import { z } from 'zod';

/**
 * Server side of the MCP Tasks extension (`io.modelcontextprotocol/tasks`) on
 * the 2026-07-28 protocol revision. The SDK ships no server implementation, so
 * this module provides one.
 *
 * A tool call from a client that declares the extension may be answered with a
 * task handle (`resultType: "task"`) instead of its result. The client then
 * polls `tasks/get` until the task reaches a terminal status (the final
 * `CallToolResult` travels inside the `completed` status) and may stop it with
 * `tasks/cancel`.
 *
 * On 2026-07-28 HTTP every request is served by a fresh server instance, so
 * tasks live in a process-wide store keyed by an unguessable id.
 */

export const TASKS_EXTENSION_ID = 'io.modelcontextprotocol/tasks';

/** How long a task (and its result) is kept after creation. */
export const TASK_TTL_MS = 15 * 60_000;
/** Suggested polling interval for `tasks/get`. */
export const TASK_POLL_INTERVAL_MS = 1_000;
/** Most tasks kept at once; a render result can be several MB of base64. */
export const MAX_TASKS = 50;

type TaskStatus = 'working' | 'completed' | 'failed' | 'cancelled';

interface TaskRecord {
  taskId: string;
  status: TaskStatus;
  statusMessage?: string;
  createdAt: number;
  lastUpdatedAt: number;
  result?: CallToolResult;
  error?: { code: number; message: string };
  abort: AbortController;
}

const tasks = new Map<string, TaskRecord>();

const sweep = (now: number) => {
  for (const [taskId, task] of tasks) {
    if (task.createdAt + TASK_TTL_MS <= now) {
      task.abort.abort();
      tasks.delete(taskId);
    }
  }
};

const find = (taskId: string): TaskRecord => {
  sweep(Date.now());
  const task = tasks.get(taskId);
  if (!task) {
    throw new ProtocolError(ProtocolErrorCode.InvalidParams, `Unknown task: ${taskId}`);
  }
  return task;
};

const isTerminal = (status: TaskStatus) => status !== 'working';

const update = (task: TaskRecord, changes: Partial<TaskRecord>) => {
  if (isTerminal(task.status)) return;
  Object.assign(task, changes, { lastUpdatedAt: Date.now() });
};

/** The wire form of a task (`DetailedTask`). */
const describe = (task: TaskRecord) => ({
  taskId: task.taskId,
  status: task.status,
  ...(task.statusMessage !== undefined && { statusMessage: task.statusMessage }),
  createdAt: new Date(task.createdAt).toISOString(),
  lastUpdatedAt: new Date(task.lastUpdatedAt).toISOString(),
  ttlMs: TASK_TTL_MS,
  pollIntervalMs: TASK_POLL_INTERVAL_MS,
  ...(task.status === 'completed' && task.result && { result: task.result }),
  ...(task.status === 'failed' && task.error && { error: task.error }),
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Whether the client behind this request declared the Tasks extension. On
 * 2026-07-28 clients send their capabilities with every request in the `_meta`
 * envelope; 2025-era clients never do, so they always get inline results.
 */
export const clientSupportsTasks = (ctx: ServerContext): boolean => {
  const envelope: unknown = ctx.mcpReq.envelope;
  const capabilities = isObject(envelope) ? envelope[CLIENT_CAPABILITIES_META_KEY] : undefined;
  const extensions = isObject(capabilities) ? capabilities.extensions : undefined;
  return isObject(extensions) && extensions[TASKS_EXTENSION_ID] !== undefined;
};

export interface TaskControls {
  /** Aborted when the client cancels the task or it expires. */
  signal: AbortSignal;
  /** Sets the human-readable `statusMessage` shown while the task is working. */
  setStatusMessage: (message: string) => void;
}

/**
 * Starts `work` in the background and returns the `tools/call` result carrying
 * the task handle. A result with `isError: true` still completes the task (tool
 * errors are results); only an unexpected exception fails it.
 */
export const startTask = (
  work: (controls: TaskControls) => Promise<CallToolResult>
): CallToolResult => {
  const now = Date.now();
  sweep(now);

  if (tasks.size >= MAX_TASKS) {
    return {
      content: [
        {
          type: 'text',
          text: `The server is already holding ${MAX_TASKS} tasks, its limit. Try again once one has expired.`,
        },
      ],
      isError: true,
    };
  }

  const task: TaskRecord = {
    taskId: randomUUID(),
    status: 'working',
    statusMessage: 'Queued',
    createdAt: now,
    lastUpdatedAt: now,
    abort: new AbortController(),
  };
  tasks.set(task.taskId, task);

  void work({
    signal: task.abort.signal,
    setStatusMessage: (statusMessage) => update(task, { statusMessage }),
  }).then(
    (result) => update(task, { status: 'completed', statusMessage: 'Done', result }),
    (error: unknown) =>
      update(task, {
        status: 'failed',
        statusMessage: 'Failed',
        error: {
          code: ProtocolErrorCode.InternalError,
          message: error instanceof Error ? error.message : String(error),
        },
      })
  );

  // The SDK passes `resultType` through on 2026-07-28, which is how a task
  // handle replaces the tool's result on the wire.
  return { content: [], resultType: 'task', ...describe(task) } as CallToolResult;
};

const requireTasks = (ctx: ServerContext) => {
  if (!clientSupportsTasks(ctx)) {
    throw new MissingRequiredClientCapabilityError(
      { requiredCapabilities: { extensions: { [TASKS_EXTENSION_ID]: {} } } },
      `Missing required client capability: extensions.${TASKS_EXTENSION_ID}`
    );
  }
};

const TaskIdParams = z.object({ taskId: z.string() });

/**
 * The Tasks extension for a 2026-07-28 server. It does not exist on older
 * revisions, so install it only on servers built for the modern era.
 *
 * Task routing is `tools/call` middleware: for a tool listed in `taskTools`,
 * called by a client that declared the extension, the middleware answers with a
 * task handle at once and runs the rest of the chain (the tool handler,
 * including output-schema validation) in the background under the task's
 * abort signal. Every other call passes straight through.
 *
 * @param taskTools - Tool name → status message shown while it works.
 */
export const createTasksExtension = (taskTools: Record<string, string>): ServerExtension => ({
  id: TASKS_EXTENSION_ID,
  setup(ext) {
    ext.use('tools/call', (request: JSONRPCRequest, ctx, next) => {
      const name = (request.params as { name?: unknown } | undefined)?.name;
      const statusMessage = typeof name === 'string' ? taskTools[name] : undefined;
      if (statusMessage === undefined || !clientSupportsTasks(ctx)) return next(request, ctx);

      return startTask(async ({ signal, setStatusMessage }) => {
        setStatusMessage(statusMessage);
        const taskCtx: ServerContext = { ...ctx, mcpReq: { ...ctx.mcpReq, signal } };
        return (await next(request, taskCtx)) as CallToolResult;
      });
    });

    ext.setRequestHandler(
      'tasks/get',
      { params: TaskIdParams, result: z.looseObject({}) },
      async ({ taskId }, ctx) => {
        requireTasks(ctx);
        return describe(find(taskId));
      }
    );

    // These tasks never ask for input, so there is nothing to update; the
    // method is still served (and acknowledged) as the extension requires.
    ext.setRequestHandler(
      'tasks/update',
      { params: TaskIdParams, result: z.object({}) },
      async ({ taskId }, ctx) => {
        requireTasks(ctx);
        find(taskId);
        return {};
      }
    );

    ext.setRequestHandler(
      'tasks/cancel',
      { params: TaskIdParams, result: z.object({}) },
      async ({ taskId }, ctx) => {
        requireTasks(ctx);
        const task = find(taskId);
        if (!isTerminal(task.status)) {
          update(task, { status: 'cancelled', statusMessage: 'Cancelled by the client' });
          task.abort.abort();
        }
        return {};
      }
    );
  },
});

/** Forgets every task. For tests. */
export const clearTasks = () => {
  for (const task of tasks.values()) task.abort.abort();
  tasks.clear();
};
