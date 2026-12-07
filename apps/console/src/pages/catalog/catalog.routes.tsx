import type { RouteObject } from 'react-router';
import { lazyPage } from '@/app/lazy';
import { ROUTES } from '@/app/routes.constants';

const CheckoutLinksPage = lazyPage(
  () => import('./checkout-links/CheckoutLinksPage'),
  'CheckoutLinksPage',
);
const DiscountPage = lazyPage(() => import('./discounts/DiscountPage'), 'DiscountPage');
const DiscountsPage = lazyPage(() => import('./discounts/DiscountsPage'), 'DiscountsPage');
const GroupsPage = lazyPage(() => import('./groups/GroupsPage'), 'GroupsPage');
const MarketsPage = lazyPage(() => import('./markets/MarketsPage'), 'MarketsPage');
const ProductPage = lazyPage(() => import('./products/ProductPage'), 'ProductPage');
const ProductsPage = lazyPage(() => import('./products/ProductsPage'), 'ProductsPage');
const CatalogSettingsPage = lazyPage(
  () => import('./settings/CatalogSettingsPage'),
  'CatalogSettingsPage',
);

// The catalog pages. A "new" or "edit" route opens its sheet over the page it belongs to; an
// product's own address shows its revisions.
export const catalogRoutes: RouteObject[] = [
  { path: ROUTES.products, element: <ProductsPage /> },
  { path: ROUTES.productNew, element: <ProductsPage creating /> },
  { path: ROUTES.product, element: <ProductPage tab="revisions" /> },
  {
    path: ROUTES.productEdit,
    element: <ProductPage tab="revisions" sheet="edit" />,
  },
  { path: ROUTES.productRevisions, element: <ProductPage tab="revisions" /> },
  {
    path: ROUTES.productRevisionNew,
    element: <ProductPage tab="revisions" sheet="revision" />,
  },
  { path: ROUTES.productPrices, element: <ProductPage tab="prices" /> },
  {
    path: ROUTES.productPriceNew,
    element: <ProductPage tab="prices" sheet="price" />,
  },
  {
    path: ROUTES.productTranslations,
    element: <ProductPage tab="translations" />,
  },
  {
    path: ROUTES.productTranslation,
    element: <ProductPage tab="translations" sheet="translation" />,
  },
  { path: ROUTES.groups, element: <GroupsPage /> },
  { path: ROUTES.groupNew, element: <GroupsPage sheet="new" /> },
  { path: ROUTES.group, element: <GroupsPage sheet="edit" /> },
  { path: ROUTES.markets, element: <MarketsPage tab="markets" /> },
  {
    path: ROUTES.marketNew,
    element: <MarketsPage tab="markets" sheet="new" />,
  },
  { path: ROUTES.market, element: <MarketsPage tab="markets" sheet="edit" /> },
  { path: ROUTES.marketCoverage, element: <MarketsPage tab="coverage" /> },
  { path: ROUTES.discounts, element: <DiscountsPage /> },
  { path: ROUTES.discountNew, element: <DiscountsPage creating /> },
  { path: ROUTES.discount, element: <DiscountPage /> },
  { path: ROUTES.discountEdit, element: <DiscountPage sheet="edit" /> },
  { path: ROUTES.discountCodeNew, element: <DiscountPage sheet="newCode" /> },
  { path: ROUTES.discountCode, element: <DiscountPage sheet="editCode" /> },
  { path: ROUTES.checkoutLinks, element: <CheckoutLinksPage /> },
  { path: ROUTES.checkoutLinkNew, element: <CheckoutLinksPage sheet="new" /> },
  {
    path: ROUTES.checkoutLinkEdit,
    element: <CheckoutLinksPage sheet="edit" />,
  },
  { path: ROUTES.catalogSettings, element: <CatalogSettingsPage /> },
];
