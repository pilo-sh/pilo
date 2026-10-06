import type {
  Operation,
  OperationRequest,
  OperationResult,
} from '@pilo-platform/billing-provider-protocol';
import type { ProviderHandlers } from '../adapter.types.js';
import { StripeAdapter } from './stripe-adapter.js';
import { STRIPE_CAPABILITIES, STRIPE_PROVIDER } from './stripe.constants.js';

// Each operation runs on a Stripe client built from the credentials of that request.
export function stripeHandlers(): ProviderHandlers {
  return {
    provider: STRIPE_PROVIDER,
    capabilities: STRIPE_CAPABILITIES,
    handle<O extends Operation>(operation: O, request: OperationRequest<O>) {
      const adapter = new StripeAdapter(request.credentials);
      const call = adapter[operation] as (
        input: OperationRequest<O>,
      ) => Promise<OperationResult<O>> | OperationResult<O>;
      return call.call(adapter, request);
    },
  };
}
