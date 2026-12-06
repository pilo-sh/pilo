import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { ContactMessagesPage } from './ContactMessagesPage';
import { ContactSettingsPage } from './ContactSettingsPage';
import { EarlyAccessRequestsPage } from './EarlyAccessRequestsPage';
import { EarlyAccessSettingsPage } from './EarlyAccessSettingsPage';

// The growth pages: the early-access requests, the contact messages, and the settings of the product's public forms.
export const growthRoutes: RouteObject[] = [
  { path: ROUTES.earlyAccessRequests, element: <EarlyAccessRequestsPage /> },
  { path: ROUTES.earlyAccessSettings, element: <EarlyAccessSettingsPage /> },
  { path: ROUTES.contactMessages, element: <ContactMessagesPage /> },
  { path: ROUTES.contactSettings, element: <ContactSettingsPage /> },
];
