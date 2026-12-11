import type { McpServer } from '@modelcontextprotocol/server';
import type { z } from 'zod';
import { scopesOfRoute } from './admin-client.js';
import type { AdminClient } from './admin-client.types.js';
import { OperationNotAllowedError, PiloAdminError, ToolInputError } from './errors.js';
import { redact } from './redaction.js';
import * as results from './results.js';
import {
  PERSONAL_DATA_NOTE,
  TOOL_SPECS,
  UNTRUSTED_DATA_NOTE,
  WEBHOOK_SECRET_WITHHELD,
} from './tools.constants.js';
import * as schemas from './tools.schemas.js';
import type { ToolName, ToolResult, ToolSpec } from './tools.types.js';

/** The scopes a tool needs: those of the admin operations it calls. */
export function scopesOf(spec: ToolSpec): string[] {
  return [...new Set(spec.routes.flatMap((route) => scopesOfRoute(route)))];
}

/** Which scope a refused route needed, said as the credential's owner would fix it. */
function scopeHint(scopes: readonly string[]): string {
  if (scopes.length === 0) return 'the scope of this route';
  if (scopes.length === 1) return `the scope ${scopes[0]}`;
  return `one of the scopes ${scopes.join(', ')} (all are required)`;
}

/** What the assistant reads before calling a tool. */
export function describe(spec: ToolSpec): string {
  return [
    spec.description,
    spec.personalData ? PERSONAL_DATA_NOTE : '',
    UNTRUSTED_DATA_NOTE,
    `Needs the admin scope${spec.routes.length > 1 ? 's' : ''} ${scopesOf(spec).join(', ')}.`,
  ]
    .filter((part) => part !== '')
    .join(' ');
}

/** A refusal of Pilo, as one short line: its code, status and request id, and what to do. */
export function errorText(error: unknown): string {
  if (error instanceof PiloAdminError) {
    const hint =
      error.status === 401
        ? ' The admin credential was refused: check PILO_ADMIN_TOKEN (README.md → Credential).'
        : error.code === 'INSUFFICIENT_SCOPE'
          ? ` The credential lacks ${scopeHint(scopesOfRoute(error.route))}.`
          : '';
    const request = error.requestId === undefined ? '' : ` Request id: ${error.requestId}.`;
    const status = error.status === 0 ? 'no answer' : `HTTP ${error.status}`;
    const verb = error.status === 0 ? 'Pilo could not be reached for' : 'Pilo refused';
    return `${verb} ${error.route}: ${error.code} (${status}): ${error.message}.${hint}${request}`;
  }
  if (error instanceof OperationNotAllowedError || error instanceof ToolInputError) {
    return error.message;
  }
  return 'The tool failed unexpectedly; nothing more is reported, to keep secrets out of the conversation.';
}

function register<Schema extends z.ZodObject>(
  server: McpServer,
  name: ToolName,
  inputSchema: Schema,
  credential: string,
  handler: (input: z.infer<Schema>) => Promise<unknown>,
): void {
  const spec: ToolSpec = TOOL_SPECS[name];
  const secrets = [credential];
  server.registerTool(
    name,
    {
      title: spec.title,
      description: describe(spec),
      inputSchema,
      annotations: { title: spec.title, ...spec.hints },
    },
    // The SDK validates the input against the schema before calling: its generic callback type
    // does not follow a schema passed through a generic, hence the cast of this one callback.
    (async (input: z.infer<Schema>): Promise<ToolResult> => {
      try {
        const data = (await handler(input)) as Record<string, unknown>;
        const text = redact(JSON.stringify(data, null, 2), secrets);
        // The same redaction applies to the structured copy: it is rebuilt from the text.
        return {
          content: [{ type: 'text', text }],
          structuredContent: JSON.parse(text) as Record<string, unknown>,
        };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: 'text', text: redact(errorText(error), secrets) }],
        };
      }
    }) as never,
  );
}

async function section<T>(read: () => Promise<T>): Promise<T | { unavailable: string }> {
  try {
    return await read();
  } catch (error) {
    return { unavailable: error instanceof PiloAdminError ? error.code : 'ERROR' };
  }
}

function registerReadTools(server: McpServer, client: AdminClient, credential: string): void {
  register(server, 'pilo_application_overview', schemas.EMPTY_INPUT, credential, async () => {
    const [provider, tax, catalog, webhooks, keys] = await Promise.all([
      section(() => client.request('GET', '/v1/admin/billing/provider')),
      section(() => client.request('GET', '/v1/admin/billing/tax')),
      section(() => client.request('GET', '/v1/admin/catalog/products')),
      section(() => client.request('GET', '/v1/admin/webhooks/endpoints')),
      section(() => client.request('GET', '/v1/admin/api-keys')),
    ]);
    return {
      billing:
        'unavailable' in provider
          ? provider
          : {
              configured: provider.configured,
              provider: provider.provider,
              mode: provider.mode,
              livemode: provider.livemode,
              accountName: provider.accountName,
              taxHandling: 'unavailable' in tax ? null : tax.taxHandling,
              priceTaxBehavior: 'unavailable' in tax ? null : tax.priceTaxBehavior,
              taxAtProvider: 'unavailable' in tax ? tax : tax.provider,
            },
      catalog:
        'unavailable' in catalog
          ? catalog
          : {
              products: catalog.items.length,
              activeProducts: catalog.items.filter((product) => product.active).length,
              plans: catalog.items.filter((product) => product.kind === 'plan').length,
              activePrices: catalog.items.flatMap((product) =>
                product.prices.filter((value) => value.active),
              ).length,
            },
      webhooks:
        'unavailable' in webhooks
          ? webhooks
          : {
              endpoints: webhooks.items.length,
              disabled: webhooks.items.filter((item) => !item.enabled).length,
              failing: webhooks.items
                .filter((item) => item.failingSince !== null)
                .map((item) => ({ id: item.id, url: item.url, failingSince: item.failingSince })),
            },
      apiKeys:
        'unavailable' in keys
          ? keys
          : { active: keys.items.filter((key) => key.revokedAt === null).length },
    };
  });

  register(
    server,
    'pilo_list_catalog_products',
    schemas.LIST_CATALOG_PRODUCTS_INPUT,
    credential,
    async ({ includeInactive, limit }) => {
      const { items } = await client.request('GET', '/v1/admin/catalog/products');
      const kept = items.filter((product) => includeInactive || product.active);
      return {
        items: kept.slice(0, limit).map(results.productSummary),
        truncated: kept.length > limit,
      };
    },
  );

  register(
    server,
    'pilo_get_catalog_product',
    schemas.GET_CATALOG_PRODUCT_INPUT,
    credential,
    async ({ key }) =>
      results.productDetail(
        await client.request('GET', '/v1/admin/catalog/products/{key}', { params: { key } }),
      ),
  );

  register(server, 'pilo_get_billing_status', schemas.EMPTY_INPUT, credential, async () => {
    const provider = await client.request('GET', '/v1/admin/billing/provider');
    if (!provider.configured) {
      return { provider: { configured: false }, tax: null, priceMappings: [] };
    }
    const [tax, mappings] = await Promise.all([
      section(() => client.request('GET', '/v1/admin/billing/tax')),
      client.request('GET', '/v1/admin/billing/prices'),
    ]);
    return {
      provider: {
        configured: true,
        id: provider.id,
        key: provider.key,
        provider: provider.provider,
        mode: provider.mode,
        livemode: provider.livemode,
        accountName: provider.accountName,
        externalAccountId: provider.externalAccountId,
        webhookSource: provider.webhookSource,
      },
      tax,
      priceMappings: mappings.items,
    };
  });

  register(
    server,
    'pilo_search_organizations',
    schemas.SEARCH_ORGANIZATIONS_INPUT,
    credential,
    async ({ q, commerce, limit, cursor }) =>
      results.page(
        await client.request('GET', '/v1/admin/organizations', {
          query: { q, commerce, limit, cursor },
        }),
        results.organization,
      ),
  );

  register(
    server,
    'pilo_get_organization',
    schemas.ORGANIZATION_INPUT,
    credential,
    async ({ organizationId }) =>
      client.request('GET', '/v1/admin/organizations/{id}', { params: { id: organizationId } }),
  );

  register(
    server,
    'pilo_list_organization_members',
    schemas.LIST_ORGANIZATION_MEMBERS_INPUT,
    credential,
    async ({ organizationId, limit, cursor }) =>
      results.page(
        await client.request('GET', '/v1/admin/organizations/{id}/members', {
          params: { id: organizationId },
          query: { limit, cursor },
        }),
        (member) => member,
      ),
  );

  register(
    server,
    'pilo_search_accounts',
    schemas.SEARCH_ACCOUNTS_INPUT,
    credential,
    async ({ q, status, access, limit, cursor }) =>
      results.page(
        await client.request('GET', '/v1/admin/accounts', {
          query: { q, status, access, limit, cursor },
        }),
        results.account,
      ),
  );

  register(
    server,
    'pilo_list_subscriptions',
    schemas.LIST_SUBSCRIPTIONS_INPUT,
    credential,
    async ({ q, status, product, from, to, limit, cursor }) => {
      const answer = await client.request('GET', '/v1/admin/sales/subscriptions', {
        query: { q, status, product, from, to, limit, cursor },
      });
      return { ...results.page(answer, results.subscription), counts: answer.counts };
    },
  );

  register(
    server,
    'pilo_list_purchases',
    schemas.LIST_PURCHASES_INPUT,
    credential,
    async ({ q, status, product, from, to, limit, cursor }) => {
      const answer = await client.request('GET', '/v1/admin/sales/purchases', {
        query: { q, status, product, from, to, limit, cursor },
      });
      return { ...results.page(answer, results.purchase), counts: answer.counts };
    },
  );

  register(
    server,
    'pilo_get_revenue_summary',
    schemas.REVENUE_SUMMARY_INPUT,
    credential,
    async ({ period }) =>
      results.revenueSummary(
        await client.request('GET', '/v1/admin/analytics', { query: { period } }),
      ),
  );

  register(
    server,
    'pilo_list_webhook_endpoints',
    schemas.LIMIT_INPUT,
    credential,
    async ({ limit }) => {
      const { items } = await client.request('GET', '/v1/admin/webhooks/endpoints');
      return {
        items: items.slice(0, limit).map(results.endpoint),
        truncated: items.length > limit,
      };
    },
  );

  register(
    server,
    'pilo_list_webhook_deliveries',
    schemas.LIST_WEBHOOK_DELIVERIES_INPUT,
    credential,
    async ({ endpointId, status, limit, cursor }) =>
      results.page(
        await client.request('GET', '/v1/admin/webhooks/endpoints/{id}/deliveries', {
          params: { id: endpointId },
          query: { status, limit, cursor },
        }),
        results.delivery,
      ),
  );

  register(
    server,
    'pilo_get_webhook_delivery',
    schemas.WEBHOOK_DELIVERY_INPUT,
    credential,
    async ({ deliveryId }) =>
      results.deliveryDetail(
        await client.request('GET', '/v1/admin/webhooks/deliveries/{id}', {
          params: { id: deliveryId },
        }),
      ),
  );

  register(server, 'pilo_list_api_keys', schemas.LIMIT_INPUT, credential, async ({ limit }) => {
    const { items } = await client.request('GET', '/v1/admin/api-keys');
    return { items: items.slice(0, limit).map(results.apiKey), truncated: items.length > limit };
  });
}

function registerWriteTools(server: McpServer, client: AdminClient, credential: string): void {
  register(
    server,
    'pilo_create_catalog_product',
    schemas.CREATE_CATALOG_PRODUCT_INPUT,
    credential,
    async (input) =>
      results.productDetail(
        await client.request('POST', '/v1/admin/catalog/products', { body: input }),
      ),
  );

  register(
    server,
    'pilo_update_catalog_product',
    schemas.UPDATE_CATALOG_PRODUCT_INPUT,
    credential,
    async ({ key, ...changes }) =>
      results.productDetail(
        await client.request('PATCH', '/v1/admin/catalog/products/{key}', {
          params: { key },
          body: changes,
        }),
      ),
  );

  register(
    server,
    'pilo_add_catalog_price',
    schemas.ADD_CATALOG_PRICE_INPUT,
    credential,
    async ({ key, currency, ...rest }) =>
      results.price(
        await client.request('POST', '/v1/admin/catalog/products/{key}/prices', {
          params: { key },
          body: { ...rest, currency: currency.toLowerCase() },
        }),
      ),
  );

  register(
    server,
    'pilo_set_catalog_price_active',
    schemas.SET_CATALOG_PRICE_ACTIVE_INPUT,
    credential,
    async ({ priceId, active }) =>
      results.price(
        await client.request('PATCH', '/v1/admin/catalog/prices/{id}', {
          params: { id: priceId },
          body: { active },
        }),
      ),
  );

  register(
    server,
    'pilo_publish_prices',
    schemas.PUBLISH_PRICES_INPUT,
    credential,
    async ({ target, catalogPriceId, productId }) => {
      if (target === 'price') {
        if (catalogPriceId === undefined)
          throw new ToolInputError('catalogPriceId is required with target "price"');
        return {
          mapping: await client.request(
            'POST',
            '/v1/admin/billing/prices/{catalogPriceId}/publish',
            { params: { catalogPriceId } },
          ),
        };
      }
      if (target === 'product' && productId === undefined) {
        throw new ToolInputError('productId is required with target "product"');
      }
      return client.request('POST', '/v1/admin/billing/prices/publish', {
        body: target === 'product' ? { productId } : {},
      });
    },
  );

  register(
    server,
    'pilo_set_tax_handling',
    schemas.SET_TAX_HANDLING_INPUT,
    credential,
    async (input) => client.request('PUT', '/v1/admin/billing/tax', { body: input }),
  );

  register(
    server,
    'pilo_create_webhook_endpoint',
    schemas.CREATE_WEBHOOK_ENDPOINT_INPUT,
    credential,
    async (input) => ({
      endpoint: results.createdEndpoint(
        await client.request('POST', '/v1/admin/webhooks/endpoints', { body: input }),
      ),
      signingSecret: WEBHOOK_SECRET_WITHHELD,
    }),
  );

  register(
    server,
    'pilo_resend_webhook_delivery',
    schemas.WEBHOOK_DELIVERY_INPUT,
    credential,
    async ({ deliveryId }) =>
      results.delivery(
        await client.request('POST', '/v1/admin/webhooks/deliveries/{id}/resend', {
          params: { id: deliveryId },
        }),
      ),
  );
}

/** Registers the read tools, and the write tools only when writes are allowed. */
export function registerTools(
  server: McpServer,
  client: AdminClient,
  options: { credential: string; allowWrites: boolean },
): void {
  registerReadTools(server, client, options.credential);
  if (options.allowWrites) registerWriteTools(server, client, options.credential);
}
