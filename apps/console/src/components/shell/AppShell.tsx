import { SidebarInset, SidebarProvider } from '@shadcnstack/react/components/sidebar';
import { Spinner } from '@shadcnstack/react/components/spinner';
import { Suspense, type CSSProperties } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { mayNamePage } from '@/app/application';
import { NEXT_PARAM } from '@/app/application.constants';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useConsoleMode } from '@/mode/mode';
import { useSession, useSetupRequired } from '@/session/session';
import { AppSidebar } from './AppSidebar';
import { SIDEBAR_WIDTH } from './shell.constants';
import { TopBar } from './TopBar';

// The signed-in console: the sidebar and the page. Without a session, the first run while a
// self-hosted instance has no admin, the sign-in otherwise. The API decides anyway: this only
// spares a screen that would answer 401.
export function AppShell() {
  const { t } = useI18n();
  const location = useLocation();
  const mode = useConsoleMode();
  const session = useSession();
  const setup = useSetupRequired(session.data === null);

  if (session.isPending || (session.data === null && setup.isLoading)) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <Spinner label={t('patterns.loading')} />
      </div>
    );
  }
  if (session.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorAlert error={session.error} onRetry={() => void session.refetch()} />
      </div>
    );
  }
  if (session.data === null) {
    if (setup.data) return <Navigate to={routePath('setup')} replace />;
    // The page to return to once signed in, when the address may name one (#397).
    const next =
      location.pathname !== '/' && mayNamePage(mode, location.pathname)
        ? `?${NEXT_PARAM}=${encodeURIComponent(location.pathname)}`
        : '';
    return <Navigate to={`${routePath('signIn')}${next}`} replace />;
  }

  return (
    <SidebarProvider
      // A flat grey menu beside a white page, a hairline between them.
      style={{ '--sidebar-width': SIDEBAR_WIDTH } as CSSProperties}
    >
      <AppSidebar />
      <SidebarInset className="min-w-0 bg-background">
        <TopBar />
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </SidebarInset>
    </SidebarProvider>
  );
}
