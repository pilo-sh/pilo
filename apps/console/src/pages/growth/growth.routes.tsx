import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { NotBuilt } from '@/components/patterns/NotBuilt';

// The growth pages.
export const growthRoutes: RouteObject[] = [
  { path: ROUTES.earlyAccessSettings, element: <NotBuilt titleKey="nav.items.earlyAccess" /> },
  { path: ROUTES.contactSettings, element: <NotBuilt titleKey="nav.items.contact" /> },
];
