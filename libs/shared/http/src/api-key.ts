import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Response } from 'express';
import { API_KEY_ID_LOCAL, HTTP_ERROR_CODES } from './http.constants.js';
import { HttpError } from './http-error.js';

function extractApiKeyId(_data: unknown, context: ExecutionContext): string {
  const id: unknown = context.switchToHttp().getResponse<Response>().locals[API_KEY_ID_LOCAL];
  if (typeof id !== 'string') {
    throw new HttpError(401, HTTP_ERROR_CODES.apiKeyRequired, 'An API key is required');
  }
  return id;
}

// Parameter decorator: the id of the API key that authenticated the runtime caller, an
// identity domains may rely on (e.g. which usage source reports). Never the secret.
export const AuthenticatedApiKeyId = createParamDecorator(extractApiKeyId);
