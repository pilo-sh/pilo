import type {
  Capability,
  Operation,
  OperationRequest,
  OperationResult,
} from '@pilo-platform/billing-provider-protocol';
import type {
  TlsMaterial,
  TlsMaterialFiles,
  TlsMaterialSource,
} from '@pilo-platform/workload-tls';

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
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  security:
    | { mode: 'shared-secret'; secret: string }
    | { mode: 'mtls'; files: TlsMaterialFiles; peerIdentity: string };
}

// The workload's current TLS material, and a way to follow its rotation.
export interface RotatingTlsMaterial extends TlsMaterialSource {
  onChange(listener: (material: TlsMaterial) => void): void;
}

// How the server authenticates callers, in exactly one explicit mode (#99).
export type ServerSecurity =
  | { mode: 'shared-secret'; secret: string }
  | { mode: 'mtls'; tls: RotatingTlsMaterial; peerIdentity: string };
