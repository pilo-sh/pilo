import { Controller, Get, Inject, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { OpenAPIObject } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { HttpError, PublicRoute } from '@pilo-platform/http';
import { ApiDocs } from './api-docs.js';
import { API_DOCS_ROUTE, API_ERROR_CODES, OPENAPI_JSON_ROUTE } from './api.constants.js';

function notFound(): HttpError {
  return new HttpError(404, API_ERROR_CODES.notFound, 'Not found');
}

// The API reference (when API_DOCS_ENABLED): served by a controller like every route, so that it
// goes through the instance guard and the route declarations test (ADR-013 § 7). Public by design:
// the API documentation never relies on obscurity.
@ApiExcludeController()
@PublicRoute()
@Controller()
export class ApiDocsController {
  constructor(@Inject(ApiDocs) private readonly docs: ApiDocs) {}

  @Get(OPENAPI_JSON_ROUTE)
  openApi(): OpenAPIObject {
    const document = this.docs.document();
    if (!document) {
      throw notFound();
    }
    return document;
  }

  @Get(API_DOCS_ROUTE)
  reference(@Req() request: Request, @Res() response: Response): void {
    if (!this.docs.page(request, response)) {
      throw notFound();
    }
  }
}
