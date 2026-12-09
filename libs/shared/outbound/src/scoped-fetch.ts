import { FETCH_SCOPE } from './outbound.constants.js';
import type { Fetch } from './outbound.types.js';

let installed = false;

// Replaces the global fetch, once, with one that asks the current scope: inside `runWithFetch`
// it is the scope's fetch, anywhere else the platform's, unchanged.
function install(): void {
  if (installed) {
    return;
  }
  installed = true;
  const platformFetch = globalThis.fetch;
  globalThis.fetch = ((input, init) =>
    (FETCH_SCOPE.getStore() ?? platformFetch)(input, init)) as Fetch;
}

// Runs `work` with `scoped` as the global fetch of everything it calls and awaits. For libraries
// that call the global fetch and take no other.
export function runWithFetch<T>(scoped: Fetch, work: () => Promise<T>): Promise<T> {
  install();
  return FETCH_SCOPE.run(scoped, work);
}
