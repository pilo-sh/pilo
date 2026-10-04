import { HttpException } from '@nestjs/common';
import type { ErrorDetails, HttpErrorOptions } from './http.types.js';

// Thrown by presentation layers to map a failure to the stable error envelope (docs/API.md →
// Errors). The global exception filter adds the requestId.
export class HttpError extends HttpException {
  readonly headers: Record<string, string>;
  readonly details: ErrorDetails | undefined;

  constructor(
    status: number,
    readonly code: string,
    message: string,
    options: HttpErrorOptions = {},
  ) {
    super({ code, message }, status);
    this.headers = options.headers ?? {};
    this.details = options.details;
  }
}
