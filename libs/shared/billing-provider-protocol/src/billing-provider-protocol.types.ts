import type { z } from 'zod';
import type {
  CAPABILITIES,
  OPERATIONS,
  PROTOCOL_ERROR_CODES,
} from './billing-provider-protocol.constants.js';
import type {
  checkoutPresentationSchema,
  comparablePriceSchema,
  credentialsSchema,
  describeResponseSchema,
  operationSchemas,
  providerCheckoutSchema,
  providerEventSchema,
  providerSubscriptionSchema,
  protocolErrorSchema,
} from './billing-provider-protocol.schemas.js';

// Derived from the schemas: the wire is the contract, these types only follow it.
export type Operation = (typeof OPERATIONS)[number];
export type Capability = (typeof CAPABILITIES)[number];
export type ProtocolErrorCode = (typeof PROTOCOL_ERROR_CODES)[number];
export type Credentials = z.infer<typeof credentialsSchema>;
export type WireComparablePrice = z.infer<typeof comparablePriceSchema>;
export type WireCheckoutPresentation = z.infer<typeof checkoutPresentationSchema>;
export type WireProviderCheckout = z.infer<typeof providerCheckoutSchema>;
export type WireProviderSubscription = z.infer<typeof providerSubscriptionSchema>;
export type WireProviderEvent = z.infer<typeof providerEventSchema>;
export type DescribeResponse = z.infer<typeof describeResponseSchema>;
export type ProtocolErrorBody = z.infer<typeof protocolErrorSchema>;
export type OperationRequest<O extends Operation> = z.infer<
  (typeof operationSchemas)[O]['request']
>;
export type OperationResult<O extends Operation> = z.infer<(typeof operationSchemas)[O]['result']>;
