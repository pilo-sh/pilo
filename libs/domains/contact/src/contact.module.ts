import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo/rate-limit';
import { AddContactTopic } from './application/add-contact-topic.js';
import {
  CONTACT_MESSAGE_REPOSITORY,
  CONTACT_SETTINGS_REPOSITORY,
  CONTACT_TEAM_NOTIFIER,
  CONTACT_TOPIC_REPOSITORY,
} from './application/contact.constants.js';
import type {
  ContactMessageRepository,
  ContactSettingsRepository,
  ContactTeamNotifier,
  ContactTopicRepository,
} from './application/contact.types.js';
import { GetContactSettings } from './application/get-contact-settings.js';
import { ListContactMessages } from './application/list-contact-messages.js';
import { ListContactTopics } from './application/list-contact-topics.js';
import { RemoveContactTopic } from './application/remove-contact-topic.js';
import { SendContactMessage } from './application/send-contact-message.js';
import { UpdateContactSettings } from './application/update-contact-settings.js';
import { PostgresContactMessageRepository } from './infrastructure/postgres-contact-message.repository.js';
import { PostgresContactSettingsRepository } from './infrastructure/postgres-contact-settings.repository.js';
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
      provide: CONTACT_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresContactSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: SendContactMessage,
      useFactory: (
        messages: ContactMessageRepository,
        topics: ContactTopicRepository,
        settings: ContactSettingsRepository,
        notifier: ContactTeamNotifier,
        rateLimiter: RateLimiter,
      ) => new SendContactMessage(messages, topics, settings, notifier, rateLimiter),
      // CONTACT_TEAM_NOTIFIER is provided globally by apps/api.
      inject: [
        CONTACT_MESSAGE_REPOSITORY,
        CONTACT_TOPIC_REPOSITORY,
        CONTACT_SETTINGS_REPOSITORY,
        CONTACT_TEAM_NOTIFIER,
        RATE_LIMITER,
      ],
    },
    {
      provide: GetContactSettings,
      useFactory: (settings: ContactSettingsRepository) => new GetContactSettings(settings),
      inject: [CONTACT_SETTINGS_REPOSITORY],
    },
    {
      provide: UpdateContactSettings,
      useFactory: (settings: ContactSettingsRepository) => new UpdateContactSettings(settings),
      inject: [CONTACT_SETTINGS_REPOSITORY],
    },
    {
      provide: AddContactTopic,
      useFactory: (topics: ContactTopicRepository) => new AddContactTopic(topics),
      inject: [CONTACT_TOPIC_REPOSITORY],
    },
    {
      provide: ListContactMessages,
      useFactory: (messages: ContactMessageRepository) => new ListContactMessages(messages),
      inject: [CONTACT_MESSAGE_REPOSITORY],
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
