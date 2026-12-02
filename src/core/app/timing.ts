export interface Timed<T> {
  readonly value: T;
  readonly ms: number;
}

const round = (ms: number): number => Math.round(ms * 10) / 10;

export async function timed<T>(task: () => Promise<T>): Promise<Timed<T>> {
  const start = performance.now();
  const value = await task();
  return { value, ms: round(performance.now() - start) };
}

export function timedSync<T>(task: () => T): Timed<T> {
  const start = performance.now();
  const value = task();
  return { value, ms: round(performance.now() - start) };
}
