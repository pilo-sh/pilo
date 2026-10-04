export interface ErrorEnvelope {
  code: string;
  message: string;
  requestId: string;
}

export type SchemaDirection = 'input' | 'output';
