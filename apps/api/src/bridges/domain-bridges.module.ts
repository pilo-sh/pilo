import { Global, Module } from '@nestjs/common';
import { CONTACT_TEAM_NOTIFIER } from '@pilo-platform/contact';
import { NotificationsModule, QueueEmail } from '@pilo-platform/notifications';
import { EmailContactTeamNotifier } from './email-contact-team-notifier.js';

// Cross-domain ports (docs/ARCHITECTURE.md → Dependency rules): a domain declares a port, the
// composition root implements it with another domain's public API. Domains never import
// each other.
@Global()
@Module({
  imports: [NotificationsModule],
  providers: [
    {
      provide: CONTACT_TEAM_NOTIFIER,
      useFactory: (queueEmail: QueueEmail) => new EmailContactTeamNotifier(queueEmail),
      inject: [QueueEmail],
    },
  ],
  exports: [CONTACT_TEAM_NOTIFIER],
})
export class DomainBridgesModule {}
