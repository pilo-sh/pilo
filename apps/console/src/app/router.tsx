import { Suspense } from 'react';
import { createBrowserRouter } from 'react-router';
import type { RouteObject } from 'react-router';
import { PageFallback } from '@/components/patterns/PageFallback';
import { AppShell } from '@/components/shell/AppShell';
import { SignInPage } from '@/pages/auth/SignInPage';
import { catalogRoutes } from '@/pages/catalog/catalog.routes';
import { routesOf } from '@/mode/mode';
import type { ConsoleMode } from '@/mode/mode.types';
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

// The pages without a session in self-hosted mode: the admins' sign-in, and the first run.
const selfHostedRoutes: RouteObject[] = [
  { path: ROUTES.signIn, element: <SignInPage /> },
  {
    path: ROUTES.setup,
    element: (
      <Suspense fallback={<PageFallback />}>
        <SetupPage />
      </Suspense>
    ),
  },
];

// The pages without a session. In cloud mode the platform's developers sign in and sign up; once
// signed in, under an application, those addresses name no page.
function entryRoutes(mode: ConsoleMode, signedIn: boolean): RouteObject[] {
  if (mode.kind === 'cloud') return signedIn ? [] : cloudRoutes;
  return selfHostedRoutes;
}

// The console's pages in a mode: those without a session, then every page under the signed-in
// shell. Each section declares its own routes (pages/<section>/<section>.routes.tsx). Signed in,
// the basename carries the open application (/<slug>), so every page's path stays as it is.
// In cloud mode no instance-level page is a route (routesOf): its address is not found, like any
// unknown one.
export function createConsoleRouter(basename: string, mode: ConsoleMode, signedIn: boolean) {
  return createBrowserRouter(
    routesOf(mode, [
      ...entryRoutes(mode, signedIn),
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
    ]),
    { basename },
  );
}

// Cloud mode, signed in, at /new: the one page a signed-in developer opens outside any
// application. Any other address leaves it for the console.
export function createNewApplicationRouter(basename: string) {
  return createBrowserRouter(newApplicationRoutes, { basename });
}
