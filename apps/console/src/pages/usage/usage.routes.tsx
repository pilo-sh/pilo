import type { RouteObject } from 'react-router';
import { lazyPage } from '@/app/lazy';
import { ROUTES } from '@/app/routes.constants';

const MetersPage = lazyPage(() => import('./MetersPage'), 'MetersPage');
const PricingEditorPage = lazyPage(() => import('./PricingEditorPage'), 'PricingEditorPage');
const PricingPage = lazyPage(() => import('./PricingPage'), 'PricingPage');
const PricingVersionPage = lazyPage(() => import('./PricingVersionPage'), 'PricingVersionPage');
const SourcesPage = lazyPage(() => import('./SourcesPage'), 'SourcesPage');
const UsageSettingsPage = lazyPage(() => import('./UsageSettingsPage'), 'UsageSettingsPage');

// The usage pages. A meter's or a source's "new" and "edit" addresses open its sheet over the list.
export const usageRoutes: RouteObject[] = [
  { path: ROUTES.meters, element: <MetersPage mode="list" /> },
  { path: ROUTES.meterNew, element: <MetersPage mode="new" /> },
  { path: ROUTES.meter, element: <MetersPage mode="edit" /> },
  { path: ROUTES.sources, element: <SourcesPage mode="list" /> },
  { path: ROUTES.sourceNew, element: <SourcesPage mode="new" /> },
  { path: ROUTES.source, element: <SourcesPage mode="edit" /> },
  { path: ROUTES.pricing, element: <PricingPage /> },
  { path: ROUTES.pricingEdit, element: <PricingEditorPage /> },
  { path: ROUTES.pricingVersion, element: <PricingVersionPage /> },
  { path: ROUTES.usageSettings, element: <UsageSettingsPage /> },
];
