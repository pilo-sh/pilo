import type { ErrorDetails } from '@pilo-platform/http';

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
