import type { RouteObject } from 'react-router';
import { lazyPage } from '@/app/lazy';
import { ROUTES } from '@/app/routes.constants';

const AccountsPage = lazyPage(() => import('./AccountsPage'), 'AccountsPage');
const OrganizationActivityPage = lazyPage(
  () => import('./OrganizationActivityPage'),
  'OrganizationActivityPage',
);
const OrganizationCommercePage = lazyPage(
  () => import('./OrganizationCommercePage'),
  'OrganizationCommercePage',
);
const OrganizationCreditsPage = lazyPage(
  () => import('./OrganizationCreditsPage'),
  'OrganizationCreditsPage',
);
const OrganizationUsagePage = lazyPage(
  () => import('./OrganizationUsagePage'),
  'OrganizationUsagePage',
);
const OrganizationLedgerPage = lazyPage(
  () => import('./OrganizationLedgerPage'),
  'OrganizationLedgerPage',
);
const OrganizationMembersPage = lazyPage(
  () => import('./OrganizationMembersPage'),
  'OrganizationMembersPage',
);
const NoOrganizationSelected = lazyPage(
  () => import('./OrganizationsPage'),
  'NoOrganizationSelected',
);
const OrganizationsPage = lazyPage(() => import('./OrganizationsPage'), 'OrganizationsPage');

// The customers pages. The organizations are master-detail: the list stays beside the open
// organization, whichever tab it shows.
export const customersRoutes: RouteObject[] = [
  { path: ROUTES.accounts, element: <AccountsPage /> },
  {
    element: <OrganizationsPage />,
    children: [
      {
        path: ROUTES.customerOrganizations,
        element: <NoOrganizationSelected />,
      },
      {
        path: ROUTES.customerOrganization,
        element: <OrganizationCommercePage />,
      },
      {
        path: ROUTES.customerOrganizationMembers,
        element: <OrganizationMembersPage />,
      },
      {
        path: ROUTES.customerOrganizationCredits,
        element: <OrganizationCreditsPage />,
      },
      {
        path: ROUTES.customerOrganizationUsage,
        element: <OrganizationUsagePage />,
      },
      {
        path: ROUTES.customerOrganizationLedger,
        element: <OrganizationLedgerPage />,
      },
      {
        path: ROUTES.customerOrganizationActivity,
        element: <OrganizationActivityPage />,
      },
    ],
  },
];
