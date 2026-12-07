import type { RouteObject } from 'react-router';
import { lazyPage } from '@/app/lazy';
import { ROUTES } from '@/app/routes.constants';

const SalesCheckoutsPage = lazyPage(() => import('./SalesCheckoutsPage'), 'SalesCheckoutsPage');
const SalesPurchasesPage = lazyPage(() => import('./SalesPurchasesPage'), 'SalesPurchasesPage');
const SalesSubscriptionsPage = lazyPage(
  () => import('./SalesSubscriptionsPage'),
  'SalesSubscriptionsPage',
);

// The sales pages.
export const salesRoutes: RouteObject[] = [
  { path: ROUTES.salesSubscriptions, element: <SalesSubscriptionsPage /> },
  { path: ROUTES.salesPurchases, element: <SalesPurchasesPage /> },
  { path: ROUTES.salesCheckouts, element: <SalesCheckoutsPage /> },
];
