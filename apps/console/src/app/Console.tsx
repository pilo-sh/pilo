import { Button } from '@shadcnstack/react/components/button';
import { Spinner } from '@shadcnstack/react/components/spinner';
import { AppWindow } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { RouterProvider } from 'react-router';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { useI18n } from '@/i18n/i18n';
import {
  enterApplication,
  signOut,
  useConsoleSettings,
  useMe,
  useSession,
} from '@/session/session';
import { openApplication } from './application';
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

// Whether the address is the new-application page's, with or without a slash at its end.
function atNewApplication(): boolean {
  const path = window.location.pathname.slice(BASE.length).replace(/\/+$/, '');
  return path === ROUTES.newApplication;
}

// The console: its settings and the session first, then the applications the person administers,
// then the pages of the one the address names (#327). Signed out, the pages sit at the console's
// base and the shell sends to the sign-in. Signed in, the router's basename carries the
// application's slug, and the address is rewritten to it when it named none. Choosing another
// application loads the console again under its slug, so no read of one application is shown
// under another. In cloud mode (ADR-022 § 3) a signed-in developer also opens /new, outside any
// application.
export function Console() {
  const { t } = useI18n();
  const settings = useConsoleSettings();
  // Settings that cannot be read leave the console as self-hosted.
  const ready = !settings.isPending;
  const cloud = Boolean(settings.data?.platformUrl);
  const session = useSession();
  const signedIn = Boolean(session.data);
  const me = useMe(signedIn);

  // Opened once per person and address: a later read of /me (a role changed) keeps the router.
  const opened = useMemo(() => {
    if (!signedIn || !me.data || !ready) return undefined;
    return openApplication(currentAddress(), me.data.applications, cloud);
  }, [signedIn, me.data !== undefined, ready, cloud]);
  const router = useMemo(() => {
    if (!ready) return undefined;
    if (!signedIn) return createConsoleRouter(BASE, cloud);
    if (cloud && atNewApplication()) {
      return createNewApplicationRouter(BASE);
    }
    if (!opened) return undefined;
    enterApplication(opened.application);
    const basename = `${BASE}/${opened.application.slug}`;
    window.history.replaceState(window.history.state, '', `${basename}${opened.page}`);
    return createConsoleRouter(basename);
  }, [signedIn, opened, ready, cloud]);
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
              {cloud && !me.data.passwordSignIn && (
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
