import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { NotBuilt } from '@/components/patterns/NotBuilt';

// The settings pages.
export const settingsRoutes: RouteObject[] = [
  { path: ROUTES.signInSettings, element: <NotBuilt titleKey="nav.items.signIn" /> },
  { path: ROUTES.signInProviderNew, element: <NotBuilt titleKey="nav.items.signIn" /> },
  { path: ROUTES.signInProvider, element: <NotBuilt titleKey="nav.items.signIn" /> },
  { path: ROUTES.roles, element: <NotBuilt titleKey="nav.items.roles" /> },
  { path: ROUTES.projectRoles, element: <NotBuilt titleKey="nav.items.roles" /> },
  { path: ROUTES.roleNew, element: <NotBuilt titleKey="nav.items.roles" /> },
  { path: ROUTES.role, element: <NotBuilt titleKey="nav.items.roles" /> },
  { path: ROUTES.organizationSettings, element: <NotBuilt titleKey="nav.items.organizations" /> },
  { path: ROUTES.emailSettings, element: <NotBuilt titleKey="nav.items.emails" /> },
  { path: ROUTES.emailTemplates, element: <NotBuilt titleKey="nav.items.emails" /> },
  { path: ROUTES.emailTemplate, element: <NotBuilt titleKey="nav.items.emails" /> },
  { path: ROUTES.apiKeys, element: <NotBuilt titleKey="nav.items.apiKeys" /> },
  { path: ROUTES.apiKeyNew, element: <NotBuilt titleKey="nav.items.apiKeys" /> },
  { path: ROUTES.paymentSettings, element: <NotBuilt titleKey="nav.items.payments" /> },
  { path: ROUTES.paymentConnect, element: <NotBuilt titleKey="nav.items.payments" /> },
  { path: ROUTES.paymentPrices, element: <NotBuilt titleKey="nav.items.payments" /> },
  { path: ROUTES.webhookEvents, element: <NotBuilt titleKey="nav.items.payments" /> },
  { path: ROUTES.billingSettings, element: <NotBuilt titleKey="nav.items.payments" /> },
  { path: ROUTES.admins, element: <NotBuilt titleKey="nav.items.admins" /> },
  { path: ROUTES.adminNew, element: <NotBuilt titleKey="nav.items.admins" /> },
  { path: ROUTES.admin, element: <NotBuilt titleKey="nav.items.admins" /> },
  { path: ROUTES.accountPassword, element: <NotBuilt titleKey="nav.items.password" /> },
];
