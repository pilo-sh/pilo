import type { InstanceMode } from '@pilo/config';
import type { InstanceModeMismatchError } from '@pilo/database';

// Body of a worker health answer (#316).
export interface WorkerHealthStatus {
  status: 'ok' | 'unavailable';
}

// What the watch of the instance's recorded mode needs (#401).
export interface InstanceModeWatchOptions {
  // The mode the API recorded, read on the worker's own pool.
  read: () => Promise<InstanceMode | undefined>;
  // The mode the worker started with.
  configured: InstanceMode;
  intervalMs: number;
  // The recorded mode is no longer the worker's: it must stop.
  onMismatch: (error: InstanceModeMismatchError) => void | Promise<void>;
  // The mode could not be read this time (database unreachable): the worker keeps its mode and
  // the next reading decides.
  onUnreadable: (error: unknown) => void;
}
