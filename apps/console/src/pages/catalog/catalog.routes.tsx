import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { OFFER_REVISIONS_PATH } from './catalog.constants';
import { GroupsPage } from './groups/GroupsPage';
import { MarketsPage } from './markets/MarketsPage';
import { OfferPage } from './offers/OfferPage';
import { OffersPage } from './offers/OffersPage';
import { CatalogSettingsPage } from './settings/CatalogSettingsPage';

// The catalog pages. A "new" or "edit" route opens its sheet over the page it belongs to.
export const catalogRoutes: RouteObject[] = [
  { path: ROUTES.offers, element: <OffersPage /> },
  { path: ROUTES.offerNew, element: <OffersPage creating /> },
  { path: ROUTES.offer, element: <OfferPage tab="overview" /> },
  { path: ROUTES.offerEdit, element: <OfferPage tab="overview" sheet="edit" /> },
  { path: OFFER_REVISIONS_PATH, element: <OfferPage tab="revisions" /> },
  { path: ROUTES.offerRevisionNew, element: <OfferPage tab="revisions" sheet="revision" /> },
  { path: ROUTES.offerPrices, element: <OfferPage tab="prices" /> },
  { path: ROUTES.offerPriceNew, element: <OfferPage tab="prices" sheet="price" /> },
  { path: ROUTES.offerTranslations, element: <OfferPage tab="translations" /> },
  {
    path: ROUTES.offerTranslation,
    element: <OfferPage tab="translations" sheet="translation" />,
  },
  { path: ROUTES.groups, element: <GroupsPage /> },
  { path: ROUTES.groupNew, element: <GroupsPage sheet="new" /> },
  { path: ROUTES.group, element: <GroupsPage sheet="edit" /> },
  { path: ROUTES.markets, element: <MarketsPage tab="markets" /> },
  { path: ROUTES.marketNew, element: <MarketsPage tab="markets" sheet="new" /> },
  { path: ROUTES.market, element: <MarketsPage tab="markets" sheet="edit" /> },
  { path: ROUTES.marketCoverage, element: <MarketsPage tab="coverage" /> },
  { path: ROUTES.catalogSettings, element: <CatalogSettingsPage /> },
];
