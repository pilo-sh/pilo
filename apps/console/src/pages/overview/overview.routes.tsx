import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { OverviewPage } from './OverviewPage';

// The overview pages.
export const overviewRoutes: RouteObject[] = [{ path: ROUTES.overview, element: <OverviewPage /> }];
