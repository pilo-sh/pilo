import {
  ADAPTER_PATHS,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  operationSchemas,
  protocolErrorSchema,
  type Credentials,
  type Operation,
  type OperationRequest,
  type OperationResult,
  type WireProviderSubscription,
} from '@pilo-platform/billing-provider-protocol';
import type {
  BillingProvider,
  ProviderEvent,
  WebhookHeaders,
} from '../../application/billing.types.js';
import type {
  CancellationTiming,
  CheckoutMode,
  ComparablePrice,
  PlanChangeTiming,
  ProviderCheckout,
  ProviderSubscription,
} from '../../domain/billing.types.js';
import {
  ProviderCredentialsRejectedError,
  ProviderUnavailableError,
  WebhookSignatureError,
} from '../../domain/errors.js';
import { ADAPTER_TIMEOUT_MS, ADAPTER_UNAVAILABLE_TYPE } from '../billing.constants.js';
import type { AdapterEndpoint } from '../billing.types.js';

// The BillingProvider port, implemented by calling the provider's adapter component over
// billing-provider-protocol/v1 (ADR-010). Every response is checked against the protocol's
// schemas; an adapter that is absent, unreachable or answers outside the protocol is an
// unavailable provider, never a business answer.
export class HttpBillingProvider implements BillingProvider {
  constructor(
    private readonly endpoint: AdapterEndpoint | null,
    private readonly credentials: Credentials,
  ) {}

  verifyCredentials(): Promise<{ externalAccountId: string }> {
    return this.call('verifyCredentials', {});
  }

  async retrievePrice(externalPriceId: string): Promise<ComparablePrice | null> {
    return (await this.call('retrievePrice', { externalPriceId })).price;
  }

  createCustomer(input: {
    organizationId: string;
    email: string | null;
  }): Promise<{ externalCustomerId: string }> {
    return this.call('createCustomer', input);
  }

  async createCheckout(input: {
    mode: CheckoutMode;
    externalCustomerId: string;
    externalPriceId: string;
    quantity: number;
    reference: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<{ externalSessionId: string; url: string }> {
    const { externalCheckoutId, presentation } = await this.call('createCheckout', input);
    return { externalSessionId: externalCheckoutId, url: presentation.url };
  }

  async retrieveCheckout(externalSessionId: string): Promise<ProviderCheckout> {
    const { externalCheckoutId, ...checkout } = await this.call('retrieveCheckout', {
      externalCheckoutId: externalSessionId,
    });
    return { externalSessionId: externalCheckoutId, ...checkout };
  }

  async retrieveSubscription(externalSubscriptionId: string): Promise<ProviderSubscription> {
    return toSubscription(await this.call('retrieveSubscription', { externalSubscriptionId }));
  }

  createPortalSession(input: {
    externalCustomerId: string;
    returnUrl: string;
    cancellation: CancellationTiming;
  }): Promise<{ url: string }> {
    return this.call('createPortalSession', input);
  }

  async changeSubscription(
    externalSubscriptionId: string,
    change: { externalPriceId: string; quantity: number; timing: PlanChangeTiming },
  ): Promise<void> {
    await this.call('changeSubscription', { externalSubscriptionId, ...change });
  }

  async cancelSubscription(
    externalSubscriptionId: string,
    timing: { atPeriodEnd: boolean },
  ): Promise<ProviderSubscription> {
    return toSubscription(
      await this.call('cancelSubscription', { externalSubscriptionId, ...timing }),
    );
  }

  verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): Promise<ProviderEvent> {
    const forwarded = Object.fromEntries(
      Object.entries(headers).filter(
        (entry): entry is [string, string | string[]] => entry[1] !== undefined,
      ),
    );
    return this.call('verifyWebhook', {
      rawBody: rawBody.toString('base64'),
      headers: forwarded,
    });
  }

  private async call<O extends Operation>(
    operation: O,
    input: Omit<OperationRequest<O>, 'credentials'>,
  ): Promise<OperationResult<O>> {
    if (!this.endpoint) {
      throw new ProviderUnavailableError(ADAPTER_UNAVAILABLE_TYPE);
    }
    let response: Response;
    try {
      response = await fetch(
        new URL(`${ADAPTER_PATHS.operationPrefix}${operation}`, this.endpoint.url),
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.endpoint.secret}`,
            'content-type': 'application/json',
            [PROTOCOL_HEADER]: PROTOCOL_VERSION,
          },
          body: JSON.stringify({ ...input, credentials: this.credentials }),
          signal: AbortSignal.timeout(ADAPTER_TIMEOUT_MS),
        },
      );
    } catch {
      throw new ProviderUnavailableError(ADAPTER_UNAVAILABLE_TYPE);
    }
    const body: unknown = await response.json().catch(() => null);
    if (response.ok) {
      const result = operationSchemas[operation].result.safeParse(
        (body as { result?: unknown } | null)?.result,
      );
      if (!result.success) {
        throw new ProviderUnavailableError(ADAPTER_UNAVAILABLE_TYPE);
      }
      return result.data as OperationResult<O>;
    }
    const error = protocolErrorSchema.safeParse(body);
    switch (error.success ? error.data.error.code : null) {
      case 'CREDENTIALS_REJECTED':
        throw new ProviderCredentialsRejectedError();
      case 'WEBHOOK_SIGNATURE_INVALID':
        throw new WebhookSignatureError();
      case 'PROVIDER_UNAVAILABLE':
        throw new ProviderUnavailableError(
          (error.success && error.data.error.providerErrorType) || 'unknown_error',
        );
      default:
        // Not authenticated, another protocol version, an operation or request it refuses:
        // Platform cannot use this adapter.
        throw new ProviderUnavailableError(ADAPTER_UNAVAILABLE_TYPE);
    }
  }
}

function toSubscription(subscription: WireProviderSubscription): ProviderSubscription {
  return {
    ...subscription,
    // An adapter speaking the first v1 schema does not send it.
    currentPeriodPaid: subscription.currentPeriodPaid ?? true,
    currentPeriodStart: new Date(subscription.currentPeriodStart),
    currentPeriodEnd: new Date(subscription.currentPeriodEnd),
  };
}
