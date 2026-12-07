import type { NextFunction, Request, Response } from 'express';
import {
  CONSOLE_PAGE_METHODS,
  CONSOLE_ROOT_RESERVED_SEGMENTS,
  CONSOLE_ROUTE,
} from './api.constants.js';

// With CONSOLE_HOST set, the console is also served at the root of its host (#323), so that the
// first path segment can name an application later (#327). Before routing, a page request on that
// host outside the API's own paths is rewritten to the console's route: it is still answered by
// the console controller, behind the instance guard, like every route. Off that host, or without
// CONSOLE_HOST, nothing changes.
export function consoleAtRoot(consoleHost: string | undefined) {
  return function consoleAtRootMiddleware(
    request: Request,
    _response: Response,
    next: NextFunction,
  ): void {
    if (
      consoleHost !== undefined &&
      request.hostname === consoleHost &&
      CONSOLE_PAGE_METHODS.has(request.method) &&
      !CONSOLE_ROOT_RESERVED_SEGMENTS.has(request.path.split('/')[1] ?? '')
    ) {
      request.url = `/${CONSOLE_ROUTE}${request.url}`;
    }
    next();
  };
}
