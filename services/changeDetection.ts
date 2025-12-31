
/**
 * Simple pixel-based change detection.
 * Compares two ImageData objects and returns a score from 0 to 1.
 */
export function detectChanges(prev: ImageData, curr: ImageData): number {
  if (prev.width !== curr.width || prev.height !== curr.height) return 1;

  const pData = prev.data;
  const cData = curr.data;
  let diffPixels = 0;
  const threshold = 30; // Individual color channel difference threshold

  // Sample every 4th pixel for performance
  for (let i = 0; i < pData.length; i += 16) {
    const rDiff = Math.abs(pData[i] - cData[i]);
    const gDiff = Math.abs(pData[i + 1] - cData[i + 1]);
    const bDiff = Math.abs(pData[i + 2] - cData[i + 2]);

    if (rDiff > threshold || gDiff > threshold || bDiff > threshold) {
      diffPixels++;
    }
  }

  // Total samples = data.length / (channels * sampleStep)
  const totalSamples = pData.length / 16;
  return diffPixels / totalSamples;
}
