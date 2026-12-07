import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/components/shell/AppShell';
import { SetupPage } from '@/pages/auth/SetupPage';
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
import { consoleBasename } from './routes';

// The console's pages: the two without a session, then every page under the signed-in shell.
// Each section declares its own routes (pages/<section>/<section>.routes.tsx).
export const router = createBrowserRouter(
  [
    { path: ROUTES.signIn, element: <SignInPage /> },
    { path: ROUTES.setup, element: <SetupPage /> },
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
  { basename: consoleBasename() },
);
