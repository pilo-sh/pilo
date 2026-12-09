import { assertInstanceMode, InstanceModeMismatchError } from '@pilo/database';
import type { InstanceModeWatchOptions } from './worker.types.js';

// A worker checks the instance's mode before it consumes anything, and then keeps checking
// (#401): the API of an instance that becomes operated records it when it restarts, and a worker
// still running with the self-hosted policy must not outlive that by more than one interval.
// Returns what stops the watch.
export function watchInstanceMode(options: InstanceModeWatchOptions): () => void {
  let stopped = false;
  const check = async (): Promise<void> => {
    try {
      assertInstanceMode(await options.read(), options.configured);
    } catch (error) {
      if (stopped) {
        return;
      }
      if (error instanceof InstanceModeMismatchError) {
        stop();
        await options.onMismatch(error);
        return;
      }
      options.onUnreadable(error);
    }
  };
  const timer = setInterval(() => void check(), options.intervalMs);
  // The watch alone never keeps the process alive.
  timer.unref();
  function stop(): void {
    stopped = true;
    clearInterval(timer);
  }
  return stop;
}
