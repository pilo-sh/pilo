import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { PasswordPage } from './account/PasswordPage';
import { AdminPage } from './admins/AdminPage';
import { AdminsPage } from './admins/AdminsPage';
import { ApiKeysPage } from './api-keys/ApiKeysPage';
import { EmailSettingsPage } from './emails/EmailSettingsPage';
import { EmailTemplatePage } from './emails/EmailTemplatePage';
import { EmailTemplatesPage } from './emails/EmailTemplatesPage';
import { SignInSettingsPage } from './identity/SignInSettingsPage';
import { OrganizationSettingsPage } from './organizations/OrganizationSettingsPage';
import { BillingSettingsPage } from './payments/BillingSettingsPage';
import { PaymentPricesPage } from './payments/PaymentPricesPage';
import { PaymentProviderPage } from './payments/PaymentProviderPage';
import { WebhookEventsPage } from './payments/WebhookEventsPage';
import { RolesPage } from './roles/RolesPage';
import { WebhookEndpointPage } from './webhooks/WebhookEndpointPage';
import { WebhooksPage } from './webhooks/WebhooksPage';

// The settings pages. A "new" or "edit" route opens its sheet over the list it belongs to.
export const settingsRoutes: RouteObject[] = [
  { path: ROUTES.signInSettings, element: <SignInSettingsPage /> },
  { path: ROUTES.signInProviderNew, element: <SignInSettingsPage sheet="new" /> },
  { path: ROUTES.signInProvider, element: <SignInSettingsPage sheet="edit" /> },
  { path: ROUTES.roles, element: <RolesPage scope="organization" /> },
  { path: ROUTES.projectRoles, element: <RolesPage scope="project" /> },
  { path: ROUTES.roleNew, element: <RolesPage sheet="new" /> },
  { path: ROUTES.role, element: <RolesPage sheet="edit" /> },
  { path: ROUTES.organizationSettings, element: <OrganizationSettingsPage /> },
  { path: ROUTES.emailSettings, element: <EmailSettingsPage /> },
  { path: ROUTES.emailTemplates, element: <EmailTemplatesPage /> },
  { path: ROUTES.emailTemplate, element: <EmailTemplatePage /> },
  { path: ROUTES.apiKeys, element: <ApiKeysPage /> },
  { path: ROUTES.apiKeyNew, element: <ApiKeysPage sheet="new" /> },
  { path: ROUTES.webhooks, element: <WebhooksPage /> },
  { path: ROUTES.webhookNew, element: <WebhooksPage sheet="new" /> },
  { path: ROUTES.webhookEndpoint, element: <WebhookEndpointPage /> },
  { path: ROUTES.webhookEdit, element: <WebhookEndpointPage sheet="edit" /> },
  { path: ROUTES.webhookDelivery, element: <WebhookEndpointPage /> },
  { path: ROUTES.paymentSettings, element: <PaymentProviderPage /> },
  { path: ROUTES.paymentConnect, element: <PaymentProviderPage sheet="connect" /> },
  { path: ROUTES.paymentPrices, element: <PaymentPricesPage /> },
  { path: ROUTES.webhookEvents, element: <WebhookEventsPage /> },
  { path: ROUTES.billingSettings, element: <BillingSettingsPage /> },
  { path: ROUTES.admins, element: <AdminsPage /> },
  { path: ROUTES.adminNew, element: <AdminsPage sheet="new" /> },
  { path: ROUTES.admin, element: <AdminPage /> },
  { path: ROUTES.accountPassword, element: <PasswordPage /> },
];
