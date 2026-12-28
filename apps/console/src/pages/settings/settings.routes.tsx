import type { RouteObject } from 'react-router';
import { lazyPage } from '@/app/lazy';
import { ROUTES } from '@/app/routes.constants';

const PasswordPage = lazyPage(() => import('./account/PasswordPage'), 'PasswordPage');
const NotificationsPage = lazyPage(
  () => import('./account/NotificationsPage'),
  'NotificationsPage',
);
const AccountPage = lazyPage(() => import('@/pages/cloud/account/AccountPage'), 'AccountPage');
const SecurityPage = lazyPage(() => import('@/pages/cloud/account/SecurityPage'), 'SecurityPage');
const ApplicationSettingsPage = lazyPage(
  () => import('@/pages/cloud/application/ApplicationSettingsPage'),
  'ApplicationSettingsPage',
);
const TeamPage = lazyPage(() => import('@/pages/cloud/workspace/TeamPage'), 'TeamPage');
const WorkspaceSettingsPage = lazyPage(
  () => import('@/pages/cloud/workspace/WorkspaceSettingsPage'),
  'WorkspaceSettingsPage',
);
const AdminPage = lazyPage(() => import('./admins/AdminPage'), 'AdminPage');
const AdminsPage = lazyPage(() => import('./admins/AdminsPage'), 'AdminsPage');
const ApiKeysPage = lazyPage(() => import('./api-keys/ApiKeysPage'), 'ApiKeysPage');
const AdminKeysPage = lazyPage(() => import('./admin-keys/AdminKeysPage'), 'AdminKeysPage');
const AuditLogPage = lazyPage(() => import('./audit-log/AuditLogPage'), 'AuditLogPage');
const EmailSettingsPage = lazyPage(() => import('./emails/EmailSettingsPage'), 'EmailSettingsPage');
const EmailTemplatePage = lazyPage(() => import('./emails/EmailTemplatePage'), 'EmailTemplatePage');
const EmailTemplatesPage = lazyPage(
  () => import('./emails/EmailTemplatesPage'),
  'EmailTemplatesPage',
);
const SignInSettingsPage = lazyPage(
  () => import('./identity/SignInSettingsPage'),
  'SignInSettingsPage',
);
const OrganizationSettingsPage = lazyPage(
  () => import('./organizations/OrganizationSettingsPage'),
  'OrganizationSettingsPage',
);
const BillingSettingsPage = lazyPage(
  () => import('./payments/BillingSettingsPage'),
  'BillingSettingsPage',
);
const TaxSettingsPage = lazyPage(() => import('./payments/TaxSettingsPage'), 'TaxSettingsPage');
const PaymentPricesPage = lazyPage(
  () => import('./payments/PaymentPricesPage'),
  'PaymentPricesPage',
);
const PaymentProviderPage = lazyPage(
  () => import('./payments/PaymentProviderPage'),
  'PaymentProviderPage',
);
const WebhookEventsPage = lazyPage(
  () => import('./payments/WebhookEventsPage'),
  'WebhookEventsPage',
);
const RolesPage = lazyPage(() => import('./roles/RolesPage'), 'RolesPage');
const WebhookEndpointPage = lazyPage(
  () => import('./webhooks/WebhookEndpointPage'),
  'WebhookEndpointPage',
);
const WebhooksPage = lazyPage(() => import('./webhooks/WebhooksPage'), 'WebhooksPage');

// The settings pages. A "new" or "edit" route opens its sheet over the list it belongs to.
export const settingsRoutes: RouteObject[] = [
  { path: ROUTES.signInSettings, element: <SignInSettingsPage /> },
  {
    path: ROUTES.signInProviderNew,
    element: <SignInSettingsPage sheet="new" />,
  },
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
  { path: ROUTES.adminKeys, element: <AdminKeysPage /> },
  { path: ROUTES.adminKeyNew, element: <AdminKeysPage sheet="new" /> },
  { path: ROUTES.auditLog, element: <AuditLogPage /> },
  { path: ROUTES.webhooks, element: <WebhooksPage /> },
  { path: ROUTES.webhookNew, element: <WebhooksPage sheet="new" /> },
  { path: ROUTES.webhookEndpoint, element: <WebhookEndpointPage /> },
  { path: ROUTES.webhookEdit, element: <WebhookEndpointPage sheet="edit" /> },
  { path: ROUTES.webhookDelivery, element: <WebhookEndpointPage /> },
  { path: ROUTES.paymentSettings, element: <PaymentProviderPage /> },
  {
    path: ROUTES.paymentConnect,
    element: <PaymentProviderPage sheet="connect" />,
  },
  { path: ROUTES.paymentPrices, element: <PaymentPricesPage /> },
  { path: ROUTES.paymentImport, element: <PaymentPricesPage sheet="import" /> },
  { path: ROUTES.paymentTax, element: <TaxSettingsPage /> },
  { path: ROUTES.webhookEvents, element: <WebhookEventsPage /> },
  { path: ROUTES.billingSettings, element: <BillingSettingsPage /> },
  { path: ROUTES.admins, element: <AdminsPage /> },
  { path: ROUTES.adminNew, element: <AdminsPage sheet="new" /> },
  { path: ROUTES.admin, element: <AdminPage /> },
  { path: ROUTES.account, element: <AccountPage /> },
  { path: ROUTES.accountSecurity, element: <SecurityPage /> },
  { path: ROUTES.applicationSettings, element: <ApplicationSettingsPage /> },
  { path: ROUTES.workspaceTeam, element: <TeamPage /> },
  { path: ROUTES.workspaceSettings, element: <WorkspaceSettingsPage /> },
  { path: ROUTES.accountPassword, element: <PasswordPage /> },
  { path: ROUTES.accountNotifications, element: <NotificationsPage /> },
];
