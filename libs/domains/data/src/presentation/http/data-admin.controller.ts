import { Body, Controller, Get, Inject, Param, Put, Res } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  ADMIN_AREAS,
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
} from '@pilo-platform/http';
import type { Response } from 'express';
import { DefineCollection } from '../../application/define-collection.js';
import { GetCollection } from '../../application/get-collection.js';
import { ListCollections } from '../../application/list-collections.js';
import { COLLECTION_KEY_EXAMPLE } from './data.constants.js';
import { toCollectionResponse, toDataHttpError } from './data.mapper.js';
import {
  COLLECTION_LIST_OPENAPI,
  COLLECTION_RESPONSE_OPENAPI,
  DEFINE_COLLECTION_OPENAPI,
  defineCollectionSchema,
} from './data.schemas.js';
import type { CollectionResponse, DefineCollectionBody } from './data.types.js';

// The collections of application data the SaaS defines for itself (ADR-014). Their records are
// reached through runtime routes, not here.
@AdminRoute(ADMIN_AREAS.data)
@Controller('admin/data')
export class DataAdminController {
  constructor(
    @Inject(DefineCollection) private readonly defineCollection: DefineCollection,
    @Inject(GetCollection) private readonly getCollection: GetCollection,
    @Inject(ListCollections) private readonly listCollections: ListCollections,
  ) {}

  @Put('collections/:collection')
  @ApiOperation({
    summary: 'Define or evolve a collection',
    description:
      'Creates the collection, or applies the stated definition to it. Changes are additive only (a new optional field, more enum values, a larger maxLength, audited or deprecated turned on); anything else needs a new collection. Stating the current definition again changes nothing.',
  })
  @ApiParam({ name: 'collection', type: String, example: COLLECTION_KEY_EXAMPLE })
  @ApiBody({ schema: DEFINE_COLLECTION_OPENAPI })
  @ApiResponse({ status: 201, description: 'Created.', schema: COLLECTION_RESPONSE_OPENAPI })
  @ApiResponse({
    status: 200,
    description: 'Evolved, or unchanged.',
    schema: COLLECTION_RESPONSE_OPENAPI,
  })
  @ApiErrorResponses(400, 401, 403, 409, 422)
  async define(
    @Param('collection') key: string,
    @Body(new ZodValidationPipe(defineCollectionSchema)) body: DefineCollectionBody,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CollectionResponse> {
    try {
      const { collection, created } = await this.defineCollection.execute({ key, ...body });
      response.status(created ? 201 : 200);
      return toCollectionResponse(collection);
    } catch (error) {
      throw toDataHttpError(error);
    }
  }

  @Get('collections')
  @ApiOperation({ summary: 'List collections' })
  @ApiResponse({ status: 200, schema: COLLECTION_LIST_OPENAPI })
  @ApiErrorResponses(401, 403)
  async collections(): Promise<{ items: CollectionResponse[] }> {
    return { items: (await this.listCollections.execute()).map(toCollectionResponse) };
  }

  @Get('collections/:collection')
  @ApiOperation({ summary: 'Read a collection' })
  @ApiParam({ name: 'collection', type: String, example: COLLECTION_KEY_EXAMPLE })
  @ApiResponse({ status: 200, schema: COLLECTION_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async collection(@Param('collection') key: string): Promise<CollectionResponse> {
    try {
      return toCollectionResponse(await this.getCollection.execute(key));
    } catch (error) {
      throw toDataHttpError(error);
    }
  }
}
