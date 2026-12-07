import { Suspense } from 'react';
import { createBrowserRouter } from 'react-router';
import { PageFallback } from '@/components/patterns/PageFallback';
import { AppShell } from '@/components/shell/AppShell';
import { SignInPage } from '@/pages/auth/SignInPage';
import { catalogRoutes } from '@/pages/catalog/catalog.routes';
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

// The console's pages: the two without a session, then every page under the signed-in shell.
// Each section declares its own routes (pages/<section>/<section>.routes.tsx). Signed in, the
// basename carries the open application (/<slug>), so every page's path stays as it is.
export function createConsoleRouter(basename: string) {
  return createBrowserRouter(
    [
      { path: ROUTES.signIn, element: <SignInPage /> },
      { path: ROUTES.signInOperator, element: <SignInPage operator /> },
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
    ],
    { basename },
  );
}
