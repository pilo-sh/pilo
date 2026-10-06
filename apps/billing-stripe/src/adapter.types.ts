import type {
  Capability,
  Operation,
  OperationRequest,
  OperationResult,
} from '@pilo-platform/billing-provider-protocol';

// What a provider brings to the protocol server: its name, capabilities and one handler per
// operation. The server owns authentication, validation and errors.
export interface ProviderHandlers {
  provider: string;
  capabilities: readonly Capability[];
  handle<O extends Operation>(
    operation: O,
    request: OperationRequest<O>,
  ): Promise<OperationResult<O>> | OperationResult<O>;
}

export interface AdapterConfig {
  port: number;
  secret: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}
