import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { NotBuilt } from '@/components/patterns/NotBuilt';

// The overview pages.
export const overviewRoutes: RouteObject[] = [
  { path: ROUTES.overview, element: <NotBuilt titleKey="overview.title" /> },
];
