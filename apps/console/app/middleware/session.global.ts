import { CONSOLE_ROUTES, PUBLIC_PAGES } from '~/console.constants';

// Every page but the sign-in and the first run needs a session: without one, the console offers
// the first run while the instance has no admin, the sign-in otherwise. Signed in, those two pages
// lead to the overview. The API decides anyway: this only spares a screen that would answer 401.
export default defineNuxtRouteMiddleware(async (to) => {
  const { session, load, setupRequired } = useAdminSession();
  if (session.value === undefined) {
    await load();
  }
  const open = PUBLIC_PAGES.includes(to.path);
  if (session.value) {
    return open ? navigateTo(CONSOLE_ROUTES.overview) : undefined;
  }
  if (open) {
    return undefined;
  }
  return navigateTo((await setupRequired()) ? CONSOLE_ROUTES.setup : CONSOLE_ROUTES.signIn);
});
