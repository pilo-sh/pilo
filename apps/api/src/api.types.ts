export interface MappedError {
  status: number;
  code: string;
  message: string;
  headers: Record<string, string>;
}

export interface HealthStatus {
  status: 'ok';
}
