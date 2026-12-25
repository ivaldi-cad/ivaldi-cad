/**
 * A fixed piece of arithmetic, the yardstick for the 50 ms a frame of a drag may take (row E55). GitHub's machines differ
 * too much for a clock: the same code took 16 ms a frame on one and over 50 on another. This work took 16 ms on the
 * computer where a frame did, so a frame may take 3 times as long as this does on the same machine in the same moment.
 * It must stand alone: the browser test runs its text inside the page. Changing it changes the limit.
 */
export function fixedWork(): number {
  const n = 120, a = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => i === j ? n : 1 / (i + j + 1)));
  for (let round = 0; round < 6; round++) for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (i !== k) {
    const f = a[i]![k]! / a[k]![k]!;
    for (let j = 0; j < n; j++) a[i]![j]! -= f * a[k]![j]! * 1e-3;
  }
  return a[0]![0]!;
}
/** 50 ms a frame, said in fixed works of 16 ms. */
export const LIMIT = 3;
/** The middle one: a stutter in one frame is the machine's, a slow way of working is in every frame. */
export const middle = (xs: number[]): number => [...xs].sort((a, b) => a - b)[xs.length >> 1]!;
