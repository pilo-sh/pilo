import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

// A page loaded on its first visit: each page is its own chunk, so the console's first load
// carries only the shell and the page it opens on. The page keeps its named export.
export function lazyPage<P extends object, K extends string>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
): LazyExoticComponent<ComponentType<P>> {
  return lazy(() => load().then((module) => ({ default: module[name] })));
}
