import { Controller, Get, Inject, Param, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { HttpError, PublicRoute } from '@pilo/http';
import { API_ERROR_CODES, CONSOLE_ROUTE } from './api.constants.js';
import type { ConsoleFile } from './api.types.js';
import { ConsoleFiles } from './console-files.js';

function notFound(): HttpError {
  return new HttpError(404, API_ERROR_CODES.notFound, 'Not found');
}

// The admin console's static files, served by a controller like every route so that they go
// through the instance guard and the route declarations test (ADR-013 § 7). Public: they are the
// same for everyone and hold no data; what the console shows comes from the API, under its own
// authorization.
@ApiExcludeController()
@PublicRoute()
@Controller()
export class ConsoleController {
  constructor(@Inject(ConsoleFiles) private readonly files: ConsoleFiles) {}

  @Get()
  root(@Req() request: Request, @Res() response: Response): void {
    this.answer(request);
    response.redirect(302, `/${CONSOLE_ROUTE}/`);
  }

  @Get(CONSOLE_ROUTE)
  page(@Req() request: Request, @Res() response: Response): void {
    this.answer(request);
    if (!this.leaveConsoleRoute(request, response, [])) {
      send(response, this.files.page(), this.files.securityHeaders());
    }
  }

  @Get(`${CONSOLE_ROUTE}/*path`)
  file(@Param('path') path: string[], @Req() request: Request, @Res() response: Response): void {
    this.answer(request);
    if (!this.leaveConsoleRoute(request, response, path)) {
      send(response, this.files.find(path), this.files.securityHeaders());
    }
  }

  // On CONSOLE_HOST the console lives at the root (#323): a page asked under /console is sent
  // there, its query kept (browsers keep the fragment, such as the setup token, across a redirect).
  // Its files stay under /console. A page served at the root was rewritten to this route by
  // consoleAtRoot, so only the URL the browser asked for tells them apart.
  private leaveConsoleRoute(request: Request, response: Response, path: string[]): boolean {
    const asked = request.originalUrl;
    if (
      !this.files.atRootOn(request.hostname) ||
      !isUnderConsoleRoute(asked) ||
      !this.files.isRoute(path)
    ) {
      return false;
    }
    // Leading slashes collapsed: `//host` would be another site's address.
    response.redirect(302, `/${asked.slice(CONSOLE_ROUTE.length + 1).replace(/^[/\\]+/, '')}`);
    return true;
  }

  // Off the console's host, or without a console build, nothing is there.
  private answer(request: Request): void {
    if (!this.files.answersOn(request.hostname)) {
      throw notFound();
    }
  }
}

function isUnderConsoleRoute(url: string): boolean {
  const prefix = `/${CONSOLE_ROUTE}`;
  return (
    url === prefix || (url.startsWith(prefix) && ['/', '?'].includes(url.charAt(prefix.length)))
  );
}

function send(
  response: Response,
  found: ConsoleFile | undefined,
  securityHeaders: Record<string, string>,
): void {
  if (!found) {
    throw notFound();
  }
  response.set({ ...securityHeaders, 'Cache-Control': found.cacheControl });
  response.sendFile(found.file, { dotfiles: 'allow' });
}
