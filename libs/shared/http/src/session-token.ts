import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import { HTTP_ERROR_CODES, SESSION_TOKEN_HEADER } from './http.constants.js';
import { HttpError } from './http-error.js';

function extractSessionToken(_data: unknown, context: ExecutionContext): string {
  const token = context.switchToHttp().getRequest<Request>().header(SESSION_TOKEN_HEADER)?.trim();
  if (!token) {
    throw new HttpError(
      401,
      HTTP_ERROR_CODES.sessionRequired,
      `A session token is required in the ${SESSION_TOKEN_HEADER} header`,
    );
  }
  return token;
}

// Parameter decorator: the session token of the person the caller acts for.
export const SessionToken = createParamDecorator(extractSessionToken);

export function ApiSessionTokenHeader(): MethodDecorator & ClassDecorator {
  return ApiHeader({
    name: SESSION_TOKEN_HEADER,
    required: true,
    description: 'Session token of the signed-in person the caller acts for.',
  });
}
