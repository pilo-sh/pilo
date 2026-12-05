import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { AccountsPage } from './AccountsPage';
import { OrganizationActivityPage } from './OrganizationActivityPage';
import { OrganizationCommercePage } from './OrganizationCommercePage';
import { OrganizationCreditsPage } from './OrganizationCreditsPage';
import { OrganizationLedgerPage } from './OrganizationLedgerPage';
import { NoOrganizationSelected, OrganizationsPage } from './OrganizationsPage';

// The customers pages. The organizations are master-detail: the list stays beside the open
// organization, whichever tab it shows.
export const customersRoutes: RouteObject[] = [
  { path: ROUTES.accounts, element: <AccountsPage /> },
  {
    element: <OrganizationsPage />,
    children: [
      { path: ROUTES.customerOrganizations, element: <NoOrganizationSelected /> },
      { path: ROUTES.customerOrganization, element: <OrganizationCommercePage /> },
      { path: ROUTES.customerOrganizationCredits, element: <OrganizationCreditsPage /> },
      { path: ROUTES.customerOrganizationLedger, element: <OrganizationLedgerPage /> },
      { path: ROUTES.customerOrganizationActivity, element: <OrganizationActivityPage /> },
    ],
  },
];
