import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AdminRoute, ApiErrorResponses, ZodValidationPipe } from '@pilo-platform/http';
import { AddContactTopic } from '../../application/add-contact-topic.js';
import { ListContactTopics } from '../../application/list-contact-topics.js';
import { RemoveContactTopic } from '../../application/remove-contact-topic.js';
import { TOPIC_EXAMPLE } from './contact.constants.js';
import { toContactHttpError, toContactTopicResponse } from './contact.mapper.js';
import {
  CONTACT_TOPIC_LIST_RESPONSE_OPENAPI,
  CONTACT_TOPIC_RESPONSE_OPENAPI,
  CREATE_CONTACT_TOPIC_OPENAPI,
  createContactTopicSchema,
} from './contact.schemas.js';
import type {
  ContactTopicListResponse,
  ContactTopicResponse,
  CreateContactTopicBody,
} from './contact.types.js';

// Instance configuration of the contact form (ADR-007): a new instance starts empty.
@ApiTags('Admin · Contact')
@AdminRoute()
@Controller('admin/contact')
export class ContactAdminController {
  constructor(
    @Inject(AddContactTopic) private readonly addTopic: AddContactTopic,
    @Inject(ListContactTopics) private readonly listTopics: ListContactTopics,
    @Inject(RemoveContactTopic) private readonly removeTopic: RemoveContactTopic,
  ) {}

  @Post('topics')
  @HttpCode(201)
  @ApiOperation({ summary: 'Add a topic to the whitelist of the contact form' })
  @ApiBody({ schema: CREATE_CONTACT_TOPIC_OPENAPI })
  @ApiResponse({ status: 201, schema: CONTACT_TOPIC_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async createTopic(
    @Body(new ZodValidationPipe(createContactTopicSchema)) body: CreateContactTopicBody,
  ): Promise<ContactTopicResponse> {
    try {
      return toContactTopicResponse(await this.addTopic.execute(body));
    } catch (error) {
      throw toContactHttpError(error);
    }
  }

  @Get('topics')
  @ApiOperation({ summary: 'List the topic whitelist' })
  @ApiResponse({ status: 200, schema: CONTACT_TOPIC_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async listTopicWhitelist(): Promise<ContactTopicListResponse> {
    return { items: (await this.listTopics.execute()).map(toContactTopicResponse) };
  }

  @Delete('topics/:code')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove a topic from the whitelist',
    description: 'Future messages can no longer use it; existing messages keep it.',
  })
  @ApiParam({ name: 'code', example: TOPIC_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Topic removed.' })
  @ApiErrorResponses(401, 404)
  async deleteTopic(@Param('code') code: string): Promise<void> {
    try {
      await this.removeTopic.execute({ code });
    } catch (error) {
      throw toContactHttpError(error);
    }
  }
}
