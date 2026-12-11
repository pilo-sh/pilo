import type { AdminAnswer } from './admin-client.types.js';

// The admin answers the results are trimmed from.
export type Product = AdminAnswer<'/v1/admin/catalog/products/{key}', 'GET'>;
export type CatalogPrice = Product['prices'][number];
export type Organizations = AdminAnswer<'/v1/admin/organizations', 'GET'>;
export type Accounts = AdminAnswer<'/v1/admin/accounts', 'GET'>;
export type Subscriptions = AdminAnswer<'/v1/admin/sales/subscriptions', 'GET'>;
export type Purchases = AdminAnswer<'/v1/admin/sales/purchases', 'GET'>;
export type Analytics = AdminAnswer<'/v1/admin/analytics', 'GET'>;
export type Endpoint = AdminAnswer<'/v1/admin/webhooks/endpoints', 'GET'>['items'][number];
export type CreatedEndpoint = AdminAnswer<'/v1/admin/webhooks/endpoints', 'POST'>;
export type Deliveries = AdminAnswer<'/v1/admin/webhooks/endpoints/{id}/deliveries', 'GET'>;
export type Delivery = AdminAnswer<'/v1/admin/webhooks/deliveries/{id}', 'GET'>;
export type ApiKey = AdminAnswer<'/v1/admin/api-keys', 'GET'>['items'][number];
