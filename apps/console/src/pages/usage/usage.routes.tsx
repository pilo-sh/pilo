import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { MetersPage } from './MetersPage';
import { PricingEditorPage } from './PricingEditorPage';
import { PricingPage } from './PricingPage';
import { PricingVersionPage } from './PricingVersionPage';
import { SourcesPage } from './SourcesPage';
import { UsageSettingsPage } from './UsageSettingsPage';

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
