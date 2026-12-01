import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { NotBuilt } from '@/components/patterns/NotBuilt';

// The sales pages.
export const salesRoutes: RouteObject[] = [
  {
    path: ROUTES.salesSubscriptions,
    element: <NotBuilt titleKey="nav.items.salesSubscriptions" />,
  },
  { path: ROUTES.salesPurchases, element: <NotBuilt titleKey="nav.items.salesPurchases" /> },
];
