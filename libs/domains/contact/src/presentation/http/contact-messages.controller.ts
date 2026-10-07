import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiClientIpHeader,
  ApiErrorResponses,
  ClientIp,
  RuntimeRoute,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { SendContactMessage } from '../../application/send-contact-message.js';
import { toContactHttpError, toContactMessageResponse } from './contact.mapper.js';
import {
  CONTACT_MESSAGE_RESPONSE_OPENAPI,
  SEND_CONTACT_MESSAGE_OPENAPI,
  sendContactMessageSchema,
} from './contact.schemas.js';
import type { ContactMessageResponse, SendContactMessageBody } from './contact.types.js';

@ApiTags('Contact')
@RuntimeRoute(RUNTIME_AREAS.forms)
@Controller('contact-messages')
export class ContactMessagesController {
  constructor(
    @Inject(SendContactMessage) private readonly sendContactMessage: SendContactMessage,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Send a contact message to the team from the public landing' })
  @ApiClientIpHeader()
  @ApiBody({ schema: SEND_CONTACT_MESSAGE_OPENAPI })
  @ApiResponse({
    status: 201,
    description: 'Message stored for the team.',
    schema: CONTACT_MESSAGE_RESPONSE_OPENAPI,
  })
  @ApiErrorResponses(400, 401, 422, 429)
  async send(
    @Body(new ZodValidationPipe(sendContactMessageSchema)) body: SendContactMessageBody,
    @ClientIp() clientIp: string,
  ): Promise<ContactMessageResponse> {
    try {
      return toContactMessageResponse(await this.sendContactMessage.execute({ ...body, clientIp }));
    } catch (error) {
      throw toContactHttpError(error);
    }
  }
}
