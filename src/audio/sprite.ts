/** Finds the codec's delay or trim from the sync click at 100 ms (SG §13.11). */
export function findSpriteOffset(data: Float32Array, sampleRate: number): number {
  // spec-note: §13.11 takes the loudest sample in 0–0.3 s, but codecs shrink the 2-sample click below the first pop at 0.2 s,
  // which sliced every segment about 112 ms late. Take the first onset instead: only silence precedes the click.
  const limit = Math.min(data.length, Math.ceil(sampleRate * 0.3));
  let onset = 0;
  while (onset < limit && Math.abs(data[onset] ?? 0) < 0.1) onset += 1;
  if (onset === limit) return 0;
  let peakIndex = onset;
  const end = Math.min(limit, onset + Math.ceil(sampleRate * 0.002));
  for (let index = onset + 1; index < end; index += 1) {
    if (Math.abs(data[index] ?? 0) > Math.abs(data[peakIndex] ?? 0)) peakIndex = index;
  }
  return peakIndex / sampleRate - 0.1;
}
