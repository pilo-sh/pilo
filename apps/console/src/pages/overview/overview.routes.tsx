import type { RouteObject } from 'react-router';
import { lazyPage } from '@/app/lazy';
import { ROUTES } from '@/app/routes.constants';

const OverviewPage = lazyPage(() => import('./OverviewPage'), 'OverviewPage');

// The overview pages.
export const overviewRoutes: RouteObject[] = [{ path: ROUTES.overview, element: <OverviewPage /> }];
