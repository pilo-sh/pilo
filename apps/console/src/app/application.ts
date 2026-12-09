import type { ConsoleMode } from '@/mode/mode.types';
import type { AdminApplication } from '@/session/session.types';
import { NEXT_PARAM, OUTSIDE_APPLICATION } from './application.constants';
import type { OpenedApplication } from './application.types';

// The application an address opens (#327): its first segment when it is the slug of one the
// person administers, otherwise the default one, the address kept as the page under it. So a link
// written before applications (/products) opens the default application's page. An address of a
// page outside any application in the console's mode (its sign-in, the first run or the sign-up),
// once signed in, opens the page its `next` names. Undefined when the person administers no
// application.
export function openApplication(
  address: string,
  applications: readonly AdminApplication[],
  mode: ConsoleMode,
): OpenedApplication | undefined {
  const outside = OUTSIDE_APPLICATION[mode.kind];
  const fallback = applications.find((one) => one.default) ?? applications[0];
  if (!fallback) return undefined;
  const url = new URL(address, 'http://console.invalid');
  const page = (path: string) => `${path}${url.search}${url.hash}`;
  if (outside.includes(url.pathname)) {
    const next = url.searchParams.get(NEXT_PARAM);
    // A next of its own sign-in page is not followed: it would loop.
    return next?.startsWith('/') && !outside.includes(new URL(next, url).pathname)
      ? openApplication(next, applications, mode)
      : { application: fallback, page: '/' };
  }
  const [, first = '', ...rest] = url.pathname.split('/');
  const named = applications.find((one) => one.slug === first);
  if (named) return { application: named, page: page(`/${rest.join('/')}`) };
  return { application: fallback, page: page(url.pathname) };
}
