import { Button } from '@pilo/ui/components/button';
import { Spinner } from '@pilo/ui/components/spinner';
import { AppWindow } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { RouterProvider } from 'react-router';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { useI18n } from '@/i18n/i18n';
import { useConsoleModeQuery } from '@/mode/mode';
import { SELF_HOSTED } from '@/mode/mode.constants';
import { enterApplication, signOut, useMe, useSession } from '@/session/session';
import { openApplication } from './application';
import { lastApplication, rememberApplication } from './lastApplication';
import { createConsoleRouter, createNewApplicationRouter } from './router';
import { consoleBasename, loadConsole } from './routes';
import { ROUTES } from './routes.constants';

// Where the console is served (/console, or its own host's root), read once.
const BASE = consoleBasename();

// The address under the console's base: its path, query and hash.
function currentAddress(): string {
  const { pathname, search, hash } = window.location;
  return `${pathname.slice(BASE.length) || '/'}${search}${hash}`;
}

// Whether the address is a cloud page a signed-in developer opens outside any application: a new
// application, or a password reset (its link may be opened signed in). With or without a slash at
// its end.
function atPageOutsideApplications(): boolean {
  const path = window.location.pathname.slice(BASE.length).replace(/\/+$/, '');
  return (
    path === ROUTES.newApplication ||
    path === ROUTES.passwordForgot ||
    path === ROUTES.passwordReset ||
    path === ROUTES.invitation
  );
}

// The console: its mode and the session first, then the applications the person administers,
// then the pages of the one the address names (#327). Signed out, the pages sit at the console's
// base and the shell sends to the sign-in. Signed in, the router's basename carries the
// application's slug, and the address is rewritten to it when it named none. Choosing another
// application loads the console again under its slug, so no read of one application is shown
// under another. In cloud mode (ADR-022 § 3) a signed-in developer also opens /new, outside any
// application.
export function Console() {
  const { t } = useI18n();
  const read = useConsoleModeQuery();
  // No page before the mode is known; a mode that cannot be read leaves the console self-hosted.
  const ready = !read.isPending;
  const mode = read.data ?? SELF_HOSTED;
  const session = useSession();
  const signedIn = Boolean(session.data);
  const me = useMe(signedIn);

  // Opened once per person and address: a later read of /me (a role changed) keeps the router.
  const opened = useMemo(() => {
    if (!signedIn || !me.data || !ready) return undefined;
    return openApplication(
      currentAddress(),
      me.data.applications,
      mode,
      lastApplication(me.data.id),
    );
  }, [signedIn, me.data !== undefined, ready, mode]);
  const router = useMemo(() => {
    if (!ready) return undefined;
    if (!signedIn) return createConsoleRouter(BASE, mode, false);
    if (mode.kind === 'cloud' && atPageOutsideApplications()) {
      return createNewApplicationRouter(BASE);
    }
    if (!opened) return undefined;
    enterApplication(opened.application);
    if (me.data) rememberApplication(me.data.id, opened.application.id);
    const basename = `${BASE}/${opened.application.slug}`;
    window.history.replaceState(window.history.state, '', `${basename}${opened.page}`);
    return createConsoleRouter(basename, mode, true);
  }, [signedIn, opened, ready, mode]);
  // A router replaced by another stops listening to the history. Not on unmount: StrictMode runs
  // an effect's cleanup and then the effect again with the same router.
  const previous = useRef(router);
  useEffect(() => {
    if (previous.current && previous.current !== router) previous.current.dispose();
    previous.current = router;
  }, [router]);

  if (router) return <RouterProvider router={router} />;
  if (me.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorAlert error={me.error} onRetry={() => void me.refetch()} />
      </div>
    );
  }
  if (me.data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md items-center p-8">
        <EmptyState
          icon={AppWindow}
          title={t('shell.applications.none')}
          description={t('shell.applications.noneLead')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {mode.kind === 'cloud' && (
                <Button onClick={() => loadConsole(ROUTES.newApplication)}>
                  {t('shell.applications.new')}
                </Button>
              )}
              <Button variant="outline" onClick={() => void signOut()}>
                {t('shell.signOut')}
              </Button>
            </div>
          }
        />
      </div>
    );
  }
  return (
    <div className="flex h-dvh items-center justify-center">
      <Spinner label={t('patterns.loading')} />
    </div>
  );
}
