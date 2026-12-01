/** Speech SDK reports offsets/durations in 100-nanosecond ticks. */
export function ticksToMs(ticks: number): number {
  return Math.round(ticks / 10_000);
}
