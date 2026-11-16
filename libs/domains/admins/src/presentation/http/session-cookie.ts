import type { Request, Response } from 'express';
import { ADMIN_SESSION_COOKIE } from './admins.constants.js';

// The console session token of a request, from its cookie (no cookie parser: one cookie only).
export function adminSessionTokenOf(request: Request): string | undefined {
  for (const pair of (request.header('cookie') ?? '').split(';')) {
    const separator = pair.indexOf('=');
    if (separator > 0 && pair.slice(0, separator).trim() === ADMIN_SESSION_COOKIE) {
      const value = pair.slice(separator + 1).trim();
      return value === '' ? undefined : value;
    }
  }
  return undefined;
}

export function setAdminSessionCookie(response: Response, token: string, expiresAt: Date): void {
  response.cookie(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    expires: expiresAt,
  });
}

export function clearAdminSessionCookie(response: Response): void {
  response.clearCookie(ADMIN_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
  });
}
