import { makeEdgeMaterial, stl2png } from '@scalenc/stl-to-png';

export const createPngBase64FromStl = async (
  stl: Buffer,
  width: number,
  height: number,
  cameraPosition?: [number, number, number]
): Promise<string> => {
  const pngData = stl2png(stl, {
    edgeMaterials: [makeEdgeMaterial(0.1, 0x287dad)],
    width,
    height,
    cameraPosition,
  });
  return pngData.toString('base64');
};
