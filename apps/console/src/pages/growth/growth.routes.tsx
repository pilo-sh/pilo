import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { ContactSettingsPage } from './ContactSettingsPage';
import { EarlyAccessSettingsPage } from './EarlyAccessSettingsPage';

// The growth pages: the settings of the product's public forms.
export const growthRoutes: RouteObject[] = [
  { path: ROUTES.earlyAccessSettings, element: <EarlyAccessSettingsPage /> },
  { path: ROUTES.contactSettings, element: <ContactSettingsPage /> },
];
