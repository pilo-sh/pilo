import { HttpException } from '@nestjs/common';

export interface ErrorEnvelope {
  code: string;
  message: string;
  requestId: string;
}

// Thrown by presentation layers to map a failure to the stable error envelope (docs/API.md →
// Errors). The global exception filter adds the requestId.
export class HttpError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super({ code, message }, status);
  }
}
