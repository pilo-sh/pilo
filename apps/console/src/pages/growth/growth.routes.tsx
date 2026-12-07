import type { RouteObject } from 'react-router';
import { lazyPage } from '@/app/lazy';
import { ROUTES } from '@/app/routes.constants';

const ContactMessagesPage = lazyPage(() => import('./ContactMessagesPage'), 'ContactMessagesPage');
const ContactSettingsPage = lazyPage(() => import('./ContactSettingsPage'), 'ContactSettingsPage');
const EarlyAccessRequestsPage = lazyPage(
  () => import('./EarlyAccessRequestsPage'),
  'EarlyAccessRequestsPage',
);
const EarlyAccessSettingsPage = lazyPage(
  () => import('./EarlyAccessSettingsPage'),
  'EarlyAccessSettingsPage',
);

// The growth pages: the early-access requests, the contact messages, and the settings of the product's public forms.
export const growthRoutes: RouteObject[] = [
  { path: ROUTES.earlyAccessRequests, element: <EarlyAccessRequestsPage /> },
  { path: ROUTES.earlyAccessSettings, element: <EarlyAccessSettingsPage /> },
  { path: ROUTES.contactMessages, element: <ContactMessagesPage /> },
  { path: ROUTES.contactSettings, element: <ContactSettingsPage /> },
];
