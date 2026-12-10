import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import type { Backends } from './backends.types';
import type { ConsoleView } from './console.types';

// Opens the whole console at an address, as a browser loading it would: fresh modules (the
// session, the query cache and the router live in them), the address set first, and the two APIs
// behind `fetch`. Loading the console again (another application, /new) is recorded instead of
// done: a test opens that address in turn.
export async function openConsole(path: string, backends: Backends): Promise<ConsoleView> {
  const loaded: string[] = [];
  const left: string[] = [];
  vi.resetModules();
  vi.doMock('@/app/routes', async () => ({
    ...(await vi.importActual<typeof import('@/app/routes')>('@/app/routes')),
    loadConsole: (next: string) => void loaded.push(next),
    leaveConsole: (url: string) => void left.push(url),
  }));
  vi.stubGlobal('fetch', backends.fetch);
  window.history.replaceState(null, '', `/console${path}`);

  const [{ Console }, { I18nProvider }, { queryClient }, { handleUnauthorized }, session, query] =
    await Promise.all([
      import('@/app/Console'),
      import('@/i18n/i18n'),
      import('@/lib/query-client.constants'),
      import('@/lib/api'),
      import('@/session/session'),
      import('@tanstack/react-query'),
    ]);
  handleUnauthorized(session.sessionEnded);
  const view = render(
    <query.QueryClientProvider client={queryClient}>
      <I18nProvider>
        <Console />
      </I18nProvider>
    </query.QueryClientProvider>,
  );
  return {
    user: userEvent.setup(),
    loaded,
    left,
    path: () => window.location.pathname.slice('/console'.length) || '/',
    close: () => view.unmount(),
  };
}
