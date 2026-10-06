import type { ProtocolErrorCode } from '@pilo-platform/billing-provider-protocol';

// A protocol error the adapter answers with: a code, and for PROVIDER_UNAVAILABLE the
// provider's error kind only (never its message).
export class AdapterError extends Error {
  constructor(
    readonly code: ProtocolErrorCode,
    readonly providerErrorType?: string,
  ) {
    super(code);
    this.name = 'AdapterError';
  }
}
