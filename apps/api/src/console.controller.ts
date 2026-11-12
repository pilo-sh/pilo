import { Controller, Get, Inject, Param, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { HttpError, PublicRoute } from '@pilo-platform/http';
import { API_ERROR_CODES, CONSOLE_ROUTE, CONSOLE_SECURITY_HEADERS } from './api.constants.js';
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
    send(response, this.files.page());
  }

  @Get(`${CONSOLE_ROUTE}/*path`)
  file(@Param('path') path: string[], @Req() request: Request, @Res() response: Response): void {
    this.answer(request);
    send(response, this.files.find(path));
  }

  // Off the console's host, or without a console build, nothing is there.
  private answer(request: Request): void {
    if (!this.files.answersOn(request.hostname)) {
      throw notFound();
    }
  }
}

function send(response: Response, found: ConsoleFile | undefined): void {
  if (!found) {
    throw notFound();
  }
  response.set({ ...CONSOLE_SECURITY_HEADERS, 'Cache-Control': found.cacheControl });
  response.sendFile(found.file, { dotfiles: 'allow' });
}
