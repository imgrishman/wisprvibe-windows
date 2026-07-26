import { availableParallelism } from 'node:os';

export function whisperThreadCount(): number {
  const cores = availableParallelism();
  return Math.min(24, Math.max(4, cores));
}
