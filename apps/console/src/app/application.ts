import type { AdminApplication } from '@/session/session.types';
import { NEXT_PARAM, OUTSIDE_APPLICATION } from './application.constants';
import type { OpenedApplication } from './application.types';

// The application an address opens (#327): its first segment when it is the slug of one the
// person administers, otherwise the default one, the address kept as the page under it. So a link
// written before applications (/products) opens the default application's page. A sign-in or
// setup address, once signed in, opens the page its `next` names. Undefined when the person
// administers no application.
export function openApplication(
  address: string,
  applications: readonly AdminApplication[],
): OpenedApplication | undefined {
  const fallback = applications.find((one) => one.default) ?? applications[0];
  if (!fallback) return undefined;
  const url = new URL(address, 'http://console.invalid');
  const page = (path: string) => `${path}${url.search}${url.hash}`;
  if (OUTSIDE_APPLICATION.includes(url.pathname)) {
    const next = url.searchParams.get(NEXT_PARAM);
    // A next of its own sign-in page is not followed: it would loop.
    return next?.startsWith('/') && !OUTSIDE_APPLICATION.includes(new URL(next, url).pathname)
      ? openApplication(next, applications)
      : { application: fallback, page: '/' };
  }
  const [, first = '', ...rest] = url.pathname.split('/');
  const named = applications.find((one) => one.slug === first);
  if (named) return { application: named, page: page(`/${rest.join('/')}`) };
  return { application: fallback, page: page(url.pathname) };
}
