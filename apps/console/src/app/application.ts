import type { AdminApplication } from '@/session/session.types';
import {
  CLOUD_OUTSIDE_APPLICATION,
  NEXT_PARAM,
  OUTSIDE_APPLICATION,
} from './application.constants';
import type { OpenedApplication } from './application.types';

// The application an address opens (#327): its first segment when it is the slug of one the
// person administers, otherwise the default one, the address kept as the page under it. So a link
// written before applications (/products) opens the default application's page. A sign-in or
// setup address, once signed in, opens the page its `next` names; so does a sign-up address in
// cloud mode, where those pages exist. Undefined when the person administers no application.
export function openApplication(
  address: string,
  applications: readonly AdminApplication[],
  cloud = false,
): OpenedApplication | undefined {
  const outside = cloud ? CLOUD_OUTSIDE_APPLICATION : OUTSIDE_APPLICATION;
  const fallback = applications.find((one) => one.default) ?? applications[0];
  if (!fallback) return undefined;
  const url = new URL(address, 'http://console.invalid');
  const page = (path: string) => `${path}${url.search}${url.hash}`;
  if (outside.includes(url.pathname)) {
    const next = url.searchParams.get(NEXT_PARAM);
    // A next of its own sign-in page is not followed: it would loop.
    return next?.startsWith('/') && !outside.includes(new URL(next, url).pathname)
      ? openApplication(next, applications, cloud)
      : { application: fallback, page: '/' };
  }
  const [, first = '', ...rest] = url.pathname.split('/');
  const named = applications.find((one) => one.slug === first);
  if (named) return { application: named, page: page(`/${rest.join('/')}`) };
  return { application: fallback, page: page(url.pathname) };
}
