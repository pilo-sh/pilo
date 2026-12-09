import { Suspense } from 'react';
import { createBrowserRouter } from 'react-router';
import type { RouteObject } from 'react-router';
import { PageFallback } from '@/components/patterns/PageFallback';
import { AppShell } from '@/components/shell/AppShell';
import { SignInPage } from '@/pages/auth/SignInPage';
import { catalogRoutes } from '@/pages/catalog/catalog.routes';
import { cloudRoutes, newApplicationRoutes } from '@/pages/cloud/cloud.routes';
import { customersRoutes } from '@/pages/customers/customers.routes';
import { growthRoutes } from '@/pages/growth/growth.routes';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { overviewRoutes } from '@/pages/overview/overview.routes';
import { salesRoutes } from '@/pages/sales/sales.routes';
import { settingsRoutes } from '@/pages/settings/settings.routes';
import { usageRoutes } from '@/pages/usage/usage.routes';
import { ROUTES } from './routes.constants';
import { lazyPage } from './lazy';

// The first-run page opens once per instance: it loads only then.
const SetupPage = lazyPage(() => import('@/pages/auth/SetupPage'), 'SetupPage');

// The console's pages: those without a session, then every page under the signed-in shell.
// Each section declares its own routes (pages/<section>/<section>.routes.tsx). Signed in, the
// basename carries the open application (/<slug>), so every page's path stays as it is. In cloud
// mode (`cloud`, signed out only) the platform's developers sign in at /sign-in and the sign-up
// and new-application pages exist; otherwise their addresses name no page.
export function createConsoleRouter(basename: string, cloud = false) {
  return createBrowserRouter(
    [
      ...(cloud ? cloudRoutes : [{ path: ROUTES.signIn, element: <SignInPage /> }]),
      { path: ROUTES.signInOperator, element: <SignInPage /> },
      {
        path: ROUTES.setup,
        element: (
          <Suspense fallback={<PageFallback />}>
            <SetupPage />
          </Suspense>
        ),
      },
      {
        element: <AppShell />,
        children: [
          ...overviewRoutes,
          ...customersRoutes,
          ...salesRoutes,
          ...catalogRoutes,
          ...usageRoutes,
          ...growthRoutes,
          ...settingsRoutes,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ] satisfies RouteObject[],
    { basename },
  );
}

// Cloud mode, signed in, at /new: the one page a signed-in developer opens outside any
// application. Any other address leaves it for the console.
export function createNewApplicationRouter(basename: string) {
  return createBrowserRouter(newApplicationRoutes, { basename });
}
