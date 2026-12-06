import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ApiQueryParams,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo/http';
import { CONTACT_MESSAGE_LIST_LIMITS } from '../../application/contact.constants.js';
import { ListContactMessages } from '../../application/list-contact-messages.js';
import { AddContactTopic } from '../../application/add-contact-topic.js';
import { GetContactSettings } from '../../application/get-contact-settings.js';
import { ListContactTopics } from '../../application/list-contact-topics.js';
import { RemoveContactTopic } from '../../application/remove-contact-topic.js';
import { UpdateContactSettings } from '../../application/update-contact-settings.js';
import { TOPIC_EXAMPLE } from './contact.constants.js';
import {
  toContactHttpError,
  toContactMessageListResponse,
  toContactSettingsResponse,
  toContactTopicResponse,
} from './contact.mapper.js';
import {
  CONTACT_MESSAGE_LIST_RESPONSE_OPENAPI,
  CONTACT_SETTINGS_RESPONSE_OPENAPI,
  contactMessageQuerySchema,
  CONTACT_TOPIC_LIST_RESPONSE_OPENAPI,
  CONTACT_TOPIC_RESPONSE_OPENAPI,
  CREATE_CONTACT_TOPIC_OPENAPI,
  createContactTopicSchema,
  UPDATE_CONTACT_SETTINGS_OPENAPI,
  updateContactSettingsSchema,
} from './contact.schemas.js';
import type {
  ContactMessageListResponse,
  ContactMessageQuery,
  ContactSettingsResponse,
  ContactTopicListResponse,
  ContactTopicResponse,
  CreateContactTopicBody,
  UpdateContactSettingsBody,
} from './contact.types.js';

// Instance configuration of the contact form (ADR-007): a new instance starts empty.
@AdminRoute(ADMIN_AREAS.content)
@Controller('admin/contact')
export class ContactAdminController {
  constructor(
    @Inject(AddContactTopic) private readonly addTopic: AddContactTopic,
    @Inject(ListContactTopics) private readonly listTopics: ListContactTopics,
    @Inject(RemoveContactTopic) private readonly removeTopic: RemoveContactTopic,
    @Inject(GetContactSettings) private readonly getSettings: GetContactSettings,
    @Inject(UpdateContactSettings) private readonly updateSettings: UpdateContactSettings,
    @Inject(ListContactMessages) private readonly listMessages: ListContactMessages,
  ) {}

  @Get('messages')
  @ApiOperation({
    summary: 'Messages sent through the contact form, newest first',
    description: 'Filtered by topic code when `topic` is given.',
  })
  @ApiQueryParams(contactMessageQuerySchema)
  @ApiResponse({ status: 200, schema: CONTACT_MESSAGE_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async messages(
    @Query(new ZodValidationPipe(contactMessageQuerySchema)) query: ContactMessageQuery,
  ): Promise<ContactMessageListResponse> {
    return toContactMessageListResponse(
      await this.listMessages.execute({
        topic: query.topic,
        before: query.cursor,
        limit: query.limit ?? CONTACT_MESSAGE_LIST_LIMITS.default,
      }),
    );
  }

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

  @Get('settings')
  @ApiOperation({ summary: 'Read the contact settings' })
  @ApiResponse({ status: 200, schema: CONTACT_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async readSettings(): Promise<ContactSettingsResponse> {
    return toContactSettingsResponse(await this.getSettings.execute());
  }

  @Put('settings')
  @ApiOperation({
    summary: 'Replace the contact settings',
    description: 'Each new message is emailed to the notification recipients (none by default).',
  })
  @ApiBody({ schema: UPDATE_CONTACT_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: CONTACT_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async replaceSettings(
    @Body(new ZodValidationPipe(updateContactSettingsSchema)) body: UpdateContactSettingsBody,
  ): Promise<ContactSettingsResponse> {
    try {
      return toContactSettingsResponse(await this.updateSettings.execute(body));
    } catch (error) {
      throw toContactHttpError(error);
    }
  }
}
