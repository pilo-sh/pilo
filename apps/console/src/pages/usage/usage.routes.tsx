import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { NotBuilt } from '@/components/patterns/NotBuilt';

// The usage pages.
export const usageRoutes: RouteObject[] = [
  { path: ROUTES.meters, element: <NotBuilt titleKey="nav.items.meters" /> },
  { path: ROUTES.meterNew, element: <NotBuilt titleKey="nav.items.meters" /> },
  { path: ROUTES.meter, element: <NotBuilt titleKey="nav.items.meters" /> },
  { path: ROUTES.sources, element: <NotBuilt titleKey="nav.items.sources" /> },
  { path: ROUTES.sourceNew, element: <NotBuilt titleKey="nav.items.sources" /> },
  { path: ROUTES.source, element: <NotBuilt titleKey="nav.items.sources" /> },
  { path: ROUTES.pricing, element: <NotBuilt titleKey="nav.items.pricing" /> },
  { path: ROUTES.pricingEdit, element: <NotBuilt titleKey="nav.items.pricing" /> },
  { path: ROUTES.pricingVersion, element: <NotBuilt titleKey="nav.items.pricing" /> },
  { path: ROUTES.usageSettings, element: <NotBuilt titleKey="nav.items.usageSettings" /> },
];
