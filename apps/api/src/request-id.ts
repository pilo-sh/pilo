import type { NextFunction, Request, Response } from 'express';
import { generateId } from '@pilo-platform/ids';
import { ACCEPTED_REQUEST_ID, REQUEST_ID_HEADER, REQUEST_ID_PREFIX } from './api.constants.js';

// Accepts the caller's request ID (the BFF's, for end-to-end correlation) or generates one.
export function requestIdMiddleware(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const incoming = request.header(REQUEST_ID_HEADER);
  const requestId =
    incoming && ACCEPTED_REQUEST_ID.test(incoming) ? incoming : generateId(REQUEST_ID_PREFIX);
  response.locals['requestId'] = requestId;
  response.setHeader(REQUEST_ID_HEADER, requestId);
  next();
}

export function requestIdOf(response: Response): string {
  const requestId: unknown = response.locals['requestId'];
  return typeof requestId === 'string' ? requestId : 'unknown';
}
