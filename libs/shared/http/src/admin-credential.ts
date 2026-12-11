import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Response } from 'express';
import { ADMIN_ACCOUNT_LOCAL, ADMIN_SCOPES_LOCAL, HTTP_ERROR_CODES } from './http.constants.js';
import { HttpError } from './http-error.js';
import type { ConsoleAdminIdentity } from './http.types.js';

function extractHeldAdminScopes(_data: unknown, context: ExecutionContext): string[] {
  const held: unknown = context.switchToHttp().getResponse<Response>().locals[ADMIN_SCOPES_LOCAL];
  // Fail closed: nothing is held unless the guard said so.
  return Array.isArray(held)
    ? held.filter((scope): scope is string => typeof scope === 'string')
    : [];
}

function extractConsoleAdmin(_data: unknown, context: ExecutionContext): ConsoleAdminIdentity {
  const account: unknown = context.switchToHttp().getResponse<Response>().locals[
    ADMIN_ACCOUNT_LOCAL
  ];
  const { id, email, name } = (
    typeof account === 'object' && account !== null ? account : {}
  ) as Partial<Record<keyof ConsoleAdminIdentity, unknown>>;
  // Fail closed: a route that needs the person signed in never runs without them.
  if (
    typeof id !== 'string' ||
    id === '' ||
    typeof email !== 'string' ||
    typeof name !== 'string'
  ) {
    throw new HttpError(401, HTTP_ERROR_CODES.unauthenticated, 'Missing or invalid credentials');
  }
  return { id, email, name };
}

// Parameter decorator: the admin scopes the request's admin credential holds in its application
// (its role's, for a console session).
export const HeldAdminScopes = createParamDecorator(extractHeldAdminScopes);

// Parameter decorator: the admin a console session stands for. Only on routes a console session
// alone opens (AdminSessionOnly).
export const ConsoleAdmin = createParamDecorator(extractConsoleAdmin);
