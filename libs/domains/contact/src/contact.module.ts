import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo-platform/rate-limit';
import { CONTACT_MESSAGE_REPOSITORY } from './application/contact.constants.js';
import type { ContactMessageRepository } from './application/contact.types.js';
import { SendContactMessage } from './application/send-contact-message.js';
import { DrizzleContactMessageRepository } from './infrastructure/drizzle-contact-message.repository.js';
import { ContactMessagesController } from './presentation/http/contact-messages.controller.js';

@Module({
  controllers: [ContactMessagesController],
  providers: [
    {
      provide: CONTACT_MESSAGE_REPOSITORY,
      useFactory: (db: Database) => new DrizzleContactMessageRepository(db),
      inject: [DATABASE],
    },
    {
      provide: SendContactMessage,
      useFactory: (messages: ContactMessageRepository, rateLimiter: RateLimiter) =>
        new SendContactMessage(messages, rateLimiter),
      inject: [CONTACT_MESSAGE_REPOSITORY, RATE_LIMITER],
    },
  ],
})
export class ContactModule {}
