import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { SalesPurchasesPage } from './SalesPurchasesPage';
import { SalesSubscriptionsPage } from './SalesSubscriptionsPage';

// The sales pages.
export const salesRoutes: RouteObject[] = [
  { path: ROUTES.salesSubscriptions, element: <SalesSubscriptionsPage /> },
  { path: ROUTES.salesPurchases, element: <SalesPurchasesPage /> },
];
