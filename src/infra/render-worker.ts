import { parentPort } from 'node:worker_threads';
import { executeRenderJob, type RenderJob } from './render-job';

/**
 * Worker-thread entry point: runs render jobs posted by `runRenderJob`, one at
 * a time, and posts back either the result or the error message. Each job gets
 * a fresh OpenSCAD instance; the worker itself is reused to keep the JIT warm.
 */
parentPort?.on('message', async (job: RenderJob) => {
  try {
    const result = await executeRenderJob(job);
    parentPort?.postMessage({ ok: true, result });
  } catch (error) {
    parentPort?.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
