export interface ErrorEnvelope {
  code: string;
  message: string;
  requestId: string;
}

export type SchemaDirection = 'input' | 'output';

// admin: instance admin secret (Pilo) · runtime: API key · public: no credential.
export type RouteAudience = 'admin' | 'runtime' | 'public';
