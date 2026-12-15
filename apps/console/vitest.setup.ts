import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// React's act() warnings need this flag outside Jest.
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

// Pages are loaded on their first visit: finding them takes longer than the default second.
configure({ asyncUtilTimeout: 5000 });

// What the design system's menus and sidebar ask of a browser and jsdom lacks.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }) as MediaQueryList;
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

afterEach(() => {
  cleanup();
  // Each test opens its own browser: nothing it kept (the application last opened, #460) leaks
  // into the next.
  localStorage.clear();
});
