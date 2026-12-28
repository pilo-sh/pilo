import type { z } from 'zod';
import type { ErrorDetails } from '@pilo/http';
import type {
  auditEventResponseSchema,
  auditLogQuerySchema,
  auditLogResponseSchema,
  consoleSettingsResponseSchema,
} from './api.schemas.js';

export interface MappedError {
  status: number;
  code: string;
  message: string;
  headers: Record<string, string>;
  details?: ErrorDetails;
}

export interface HealthStatus {
  status: 'ok';
}

export type ConsoleSettingsResponse = z.output<typeof consoleSettingsResponseSchema>;

export type AuditLogQuery = z.output<typeof auditLogQuerySchema>;
export type AuditEventResponse = z.infer<typeof auditEventResponseSchema>;
export type AuditLogResponse = z.infer<typeof auditLogResponseSchema>;

// The admin API key a request presented (ADR-024), as the guard leaves it for the audit.
export interface PresentedAdminKeyIdentity {
  id: string;
  prefix: string;
  createdBy: string;
}

export type Fetch = typeof fetch;

// Who failed to authenticate: the calling service, or the person it acts for.
export type AuthenticationFailureKind = 'caller' | 'person';

// A console file to send, and how long a browser keeps it.
export interface ConsoleFile {
  file: string;
  cacheControl: string;
}

// The OpenAPI document as the contract's finishing steps read it (apps/api openapi-runtime).
export type JsonSchema = Record<string, unknown>;

export interface ContractResponse {
  description?: string;
  headers?: Record<string, unknown>;
  content?: Record<string, { schema?: JsonSchema }>;
}

export interface ContractParameter {
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema?: JsonSchema;
}

export interface ContractOperation {
  operationId?: string;
  tags?: string[];
  parameters?: ContractParameter[];
  requestBody?: { required?: boolean; content?: Record<string, { schema?: JsonSchema }> };
  responses: Record<string, ContractResponse>;
  security?: Record<string, string[]>[];
  [extension: `x-${string}`]: unknown;
}
