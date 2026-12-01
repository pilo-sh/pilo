import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { NotBuilt } from '@/components/patterns/NotBuilt';

// The catalog pages.
export const catalogRoutes: RouteObject[] = [
  { path: ROUTES.offers, element: <NotBuilt titleKey="nav.items.offers" /> },
  { path: ROUTES.offerNew, element: <NotBuilt titleKey="nav.items.offers" /> },
  { path: ROUTES.offer, element: <NotBuilt titleKey="nav.items.offers" /> },
  { path: ROUTES.offerPrices, element: <NotBuilt titleKey="nav.items.offers" /> },
  { path: ROUTES.offerPriceNew, element: <NotBuilt titleKey="nav.items.offers" /> },
  { path: ROUTES.offerRevisionNew, element: <NotBuilt titleKey="nav.items.offers" /> },
  { path: ROUTES.offerEdit, element: <NotBuilt titleKey="nav.items.offers" /> },
  { path: ROUTES.offerTranslations, element: <NotBuilt titleKey="nav.items.offers" /> },
  { path: ROUTES.offerTranslation, element: <NotBuilt titleKey="nav.items.offers" /> },
  { path: ROUTES.groups, element: <NotBuilt titleKey="nav.items.groups" /> },
  { path: ROUTES.groupNew, element: <NotBuilt titleKey="nav.items.groups" /> },
  { path: ROUTES.group, element: <NotBuilt titleKey="nav.items.groups" /> },
  { path: ROUTES.markets, element: <NotBuilt titleKey="nav.items.markets" /> },
  { path: ROUTES.marketNew, element: <NotBuilt titleKey="nav.items.markets" /> },
  { path: ROUTES.market, element: <NotBuilt titleKey="nav.items.markets" /> },
  { path: ROUTES.marketCoverage, element: <NotBuilt titleKey="nav.items.markets" /> },
  { path: ROUTES.catalogSettings, element: <NotBuilt titleKey="nav.items.catalogSettings" /> },
];
