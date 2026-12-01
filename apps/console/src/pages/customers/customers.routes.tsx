import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { AccountsPage } from './AccountsPage';
import { OrganizationCommercePage } from './OrganizationCommercePage';
import { OrganizationCreditsPage } from './OrganizationCreditsPage';
import { OrganizationLedgerPage } from './OrganizationLedgerPage';
import { OrganizationsPage } from './OrganizationsPage';

// The customers pages.
export const customersRoutes: RouteObject[] = [
  { path: ROUTES.accounts, element: <AccountsPage /> },
  { path: ROUTES.customerOrganizations, element: <OrganizationsPage /> },
  { path: ROUTES.customerOrganization, element: <OrganizationCommercePage /> },
  { path: ROUTES.customerOrganizationCredits, element: <OrganizationCreditsPage /> },
  { path: ROUTES.customerOrganizationLedger, element: <OrganizationLedgerPage /> },
];
