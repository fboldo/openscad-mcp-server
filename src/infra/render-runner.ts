import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { RenderJob, RenderJobResult } from './render-job';

type WorkerReply = { ok: true; result: RenderJobResult } | { ok: false; error: string };

export class RenderCancelledError extends Error {
  constructor() {
    super('Render cancelled');
    this.name = 'RenderCancelledError';
  }
}

/** Most renders running at once; further jobs wait for a free slot. */
export const MAX_CONCURRENT_RENDERS = Math.max(1, availableParallelism());

/**
 * In development the sources run directly (`render-worker.ts` sits next to this
 * file); in the published build both are bundled into `dist/` as `.mjs`.
 */
const workerUrl = (): URL =>
  import.meta.url.endsWith('.ts')
    ? new URL('./render-worker.ts', import.meta.url)
    : new URL('./render-worker.mjs', import.meta.url);

// A fresh worker is ~100 ms slower than a warm one (cold JIT, WASM compile),
// so finished workers go back to an idle pool. Idle workers are unref'd so they
// never keep the process alive. A worker is discarded (terminated) when its
// job is cancelled or fails unexpectedly; every job still gets a fresh OpenSCAD
// instance inside the worker.
const idle: Worker[] = [];

const takeWorker = (): Worker => {
  const worker = idle.pop() ?? new Worker(workerUrl());
  worker.removeAllListeners();
  worker.ref();
  return worker;
};

const returnWorker = (worker: Worker) => {
  worker.removeAllListeners();
  worker.unref();
  // An idle worker that dies is simply dropped from the pool.
  worker.once('exit', () => {
    const index = idle.indexOf(worker);
    if (index >= 0) idle.splice(index, 1);
  });
  worker.once('error', () => void worker.terminate());
  idle.push(worker);
};

let running = 0;
const waiting: Array<() => void> = [];

const acquireSlot = async (signal?: AbortSignal) => {
  if (running < MAX_CONCURRENT_RENDERS) {
    running++;
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      waiting.splice(waiting.indexOf(grant), 1);
      reject(new RenderCancelledError());
    };
    const grant = () => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    };
    waiting.push(grant);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
};

const releaseSlot = () => {
  const next = waiting.shift();
  if (next) next();
  else running--;
};

const runOnWorker = (job: RenderJob, signal?: AbortSignal): Promise<RenderJobResult> =>
  new Promise<RenderJobResult>((resolve, reject) => {
    if (signal?.aborted) return reject(new RenderCancelledError());

    const worker = takeWorker();
    let settled = false;

    const settle = (fn: () => void, { reusable = false } = {}) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      if (reusable) returnWorker(worker);
      else void worker.terminate();
      fn();
    };

    const onAbort = () => settle(() => reject(new RenderCancelledError()));
    signal?.addEventListener('abort', onAbort, { once: true });

    worker.once('message', (reply: WorkerReply) =>
      settle(() => (reply.ok ? resolve(reply.result) : reject(new Error(reply.error))), {
        reusable: true,
      })
    );
    worker.once('error', (error) => settle(() => reject(error)));
    worker.once('exit', (code) =>
      settle(() => reject(new Error(`Render worker exited unexpectedly (code ${code})`)))
    );

    worker.postMessage(job);
  });

/**
 * Runs a render job on a worker thread.
 *
 * OpenSCAD's WASM build renders synchronously, so running it on the main thread
 * would stall the MCP transport for the whole render: no `tasks/get` polls, no
 * cancellation, no other requests. On a worker the server stays responsive and
 * an abort terminates the render immediately.
 */
export const runRenderJob = async (
  job: RenderJob,
  { signal }: { signal?: AbortSignal } = {}
): Promise<RenderJobResult> => {
  await acquireSlot(signal);
  try {
    return await runOnWorker(job, signal);
  } finally {
    releaseSlot();
  }
};
