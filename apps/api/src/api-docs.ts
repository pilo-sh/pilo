import type { OpenAPIObject } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import type { Request, Response } from 'express';

// The API reference, published once the application exists (its document describes the
// application's own routes) and served by ApiDocsController.
export class ApiDocs {
  private published: { document: OpenAPIObject; page: ReturnType<typeof apiReference> } | undefined;

  publish(document: OpenAPIObject): void {
    this.published = { document, page: apiReference({ content: document }) };
  }

  document(): OpenAPIObject | undefined {
    return this.published?.document;
  }

  page(request: Request, response: Response): boolean {
    if (!this.published) {
      return false;
    }
    this.published.page(request, response);
    return true;
  }
}
