import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  ApiClientIpHeader,
  ApiErrorResponses,
  ClientIp,
  HttpError,
  toOpenApiSchema,
  ZodValidationPipe,
} from '@pilo-platform/http';
import { SendContactMessage } from '../../application/send-contact-message.js';
import {
  CONTACT_TOPICS,
  MESSAGE_MAX_LENGTH,
  NAME_MAX_LENGTH,
} from '../../domain/contact-message.js';
import { ContactMessageInvalidError } from '../../domain/errors.js';

const sendContactMessageSchema = z.strictObject({
  name: z.string().trim().min(1).max(NAME_MAX_LENGTH).meta({ example: 'Ada Lovelace' }),
  email: z.email().max(254).meta({ example: 'ada@example.com' }),
  topic: z.enum(CONTACT_TOPICS),
  message: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
});

const contactMessageResponseSchema = z.object({
  id: z.string().meta({ example: 'ctm_01jbz3k6w0q8m2v4t6y8a0c2e4' }),
  createdAt: z.iso.datetime(),
});

@ApiTags('Contact')
@ApiBearerAuth()
@Controller('contact-messages')
export class ContactMessagesController {
  constructor(
    @Inject(SendContactMessage) private readonly sendContactMessage: SendContactMessage,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Send a contact message to the team from the public landing' })
  @ApiClientIpHeader()
  @ApiBody({ schema: toOpenApiSchema(sendContactMessageSchema, 'input') })
  @ApiResponse({
    status: 201,
    description: 'Message stored for the team.',
    schema: toOpenApiSchema(contactMessageResponseSchema),
  })
  @ApiErrorResponses(400, 401, 429)
  async send(
    @Body(new ZodValidationPipe(sendContactMessageSchema))
    body: z.output<typeof sendContactMessageSchema>,
    @ClientIp() clientIp: string,
  ): Promise<z.infer<typeof contactMessageResponseSchema>> {
    try {
      const message = (await this.sendContactMessage.execute({ ...body, clientIp })).toState();
      return { id: message.id, createdAt: message.createdAt.toISOString() };
    } catch (error) {
      if (error instanceof ContactMessageInvalidError) {
        throw new HttpError(400, 'INVALID_REQUEST', error.message);
      }
      throw error;
    }
  }
}
