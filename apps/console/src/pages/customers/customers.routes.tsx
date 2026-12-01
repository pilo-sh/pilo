import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { NotBuilt } from '@/components/patterns/NotBuilt';

// The customers pages.
export const customersRoutes: RouteObject[] = [
  { path: ROUTES.accounts, element: <NotBuilt titleKey="nav.items.accounts" /> },
  {
    path: ROUTES.customerOrganizations,
    element: <NotBuilt titleKey="nav.items.customerOrganizations" />,
  },
  {
    path: ROUTES.customerOrganization,
    element: <NotBuilt titleKey="nav.items.customerOrganizations" />,
  },
  {
    path: ROUTES.customerOrganizationCredits,
    element: <NotBuilt titleKey="nav.items.customerOrganizations" />,
  },
  {
    path: ROUTES.customerOrganizationLedger,
    element: <NotBuilt titleKey="nav.items.customerOrganizations" />,
  },
];
