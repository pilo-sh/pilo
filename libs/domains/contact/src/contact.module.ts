import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo-platform/rate-limit';
import { AddContactTopic } from './application/add-contact-topic.js';
import {
  CONTACT_MESSAGE_REPOSITORY,
  CONTACT_TOPIC_REPOSITORY,
} from './application/contact.constants.js';
import type {
  ContactMessageRepository,
  ContactTopicRepository,
} from './application/contact.types.js';
import { ListContactTopics } from './application/list-contact-topics.js';
import { RemoveContactTopic } from './application/remove-contact-topic.js';
import { SendContactMessage } from './application/send-contact-message.js';
import { PostgresContactMessageRepository } from './infrastructure/postgres-contact-message.repository.js';
import { PostgresContactTopicRepository } from './infrastructure/postgres-contact-topic.repository.js';
import { ContactAdminController } from './presentation/http/contact-admin.controller.js';
import { ContactMessagesController } from './presentation/http/contact-messages.controller.js';

// Use cases stay framework-free: they are wired here with factories.
@Module({
  controllers: [ContactMessagesController, ContactAdminController],
  providers: [
    {
      provide: CONTACT_MESSAGE_REPOSITORY,
      useFactory: (db: Database) => new PostgresContactMessageRepository(db),
      inject: [DATABASE],
    },
    {
      provide: CONTACT_TOPIC_REPOSITORY,
      useFactory: (db: Database) => new PostgresContactTopicRepository(db),
      inject: [DATABASE],
    },
    {
      provide: SendContactMessage,
      useFactory: (
        messages: ContactMessageRepository,
        topics: ContactTopicRepository,
        rateLimiter: RateLimiter,
      ) => new SendContactMessage(messages, topics, rateLimiter),
      inject: [CONTACT_MESSAGE_REPOSITORY, CONTACT_TOPIC_REPOSITORY, RATE_LIMITER],
    },
    {
      provide: AddContactTopic,
      useFactory: (topics: ContactTopicRepository) => new AddContactTopic(topics),
      inject: [CONTACT_TOPIC_REPOSITORY],
    },
    {
      provide: ListContactTopics,
      useFactory: (topics: ContactTopicRepository) => new ListContactTopics(topics),
      inject: [CONTACT_TOPIC_REPOSITORY],
    },
    {
      provide: RemoveContactTopic,
      useFactory: (topics: ContactTopicRepository) => new RemoveContactTopic(topics),
      inject: [CONTACT_TOPIC_REPOSITORY],
    },
  ],
})
export class ContactModule {}
