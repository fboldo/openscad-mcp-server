import { executeOpenSCAD } from './openscad';
import { createPngBase64FromStl } from './stl-to-png';

export type CameraPosition = [number, number, number];

export type RenderJob =
  | { kind: 'stl'; scadCode: string }
  | {
      kind: 'png';
      scadCode: string;
      width: number;
      height: number;
      cameraPosition?: CameraPosition;
    };

export type RenderJobResult = { kind: 'stl'; stl: Uint8Array } | { kind: 'png'; pngBase64: string };

const scadToStl = async (scadCode: string): Promise<Uint8Array> => {
  const stl = await executeOpenSCAD(async (instance) => {
    const openscad = instance.getInstance();
    openscad.FS.writeFile('input.scad', scadCode);
    openscad.callMain(['input.scad', '-o', 'output.stl', '--backend=manifold']);
    return openscad.FS.readFile('output.stl') as Uint8Array;
  });

  if (!stl) {
    throw new Error('Failed to generate STL from OpenSCAD');
  }

  return stl;
};

/**
 * Runs one render job in the current thread. OpenSCAD's WASM `callMain` is
 * synchronous, so call this from a worker (see `runRenderJob`) unless blocking
 * the event loop is acceptable.
 */
export const executeRenderJob = async (job: RenderJob): Promise<RenderJobResult> => {
  const stl = await scadToStl(job.scadCode);

  if (job.kind === 'stl') {
    return { kind: 'stl', stl };
  }

  const pngBase64 = await createPngBase64FromStl(
    Buffer.from(stl),
    job.width,
    job.height,
    job.cameraPosition
  );
  return { kind: 'png', pngBase64 };
};
