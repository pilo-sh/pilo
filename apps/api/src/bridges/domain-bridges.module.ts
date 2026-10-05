import { Global, Module } from '@nestjs/common';
import { CONTACT_TEAM_NOTIFIER } from '@pilo-platform/contact';
import { GetAccounts, GetCurrentSession, IDENTITY_EMAIL_NOTIFIER } from '@pilo-platform/identity';
import { NotificationsModule, QueueEmail } from '@pilo-platform/notifications';
import { ACCOUNT_DIRECTORY, PERSON_RESOLVER } from '@pilo-platform/organizations';
import { EmailContactTeamNotifier } from './email-contact-team-notifier.js';
import { EmailIdentityNotifier } from './email-identity-notifier.js';
import { IdentityAccountDirectory } from './identity-account-directory.js';
import { IdentityPersonResolver } from './identity-person-resolver.js';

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
    {
      provide: IDENTITY_EMAIL_NOTIFIER,
      useFactory: (queueEmail: QueueEmail) => new EmailIdentityNotifier(queueEmail),
      inject: [QueueEmail],
    },
    {
      provide: PERSON_RESOLVER,
      useFactory: (currentSession: GetCurrentSession) => new IdentityPersonResolver(currentSession),
      inject: [GetCurrentSession],
    },
    {
      provide: ACCOUNT_DIRECTORY,
      useFactory: (getAccounts: GetAccounts) => new IdentityAccountDirectory(getAccounts),
      inject: [GetAccounts],
    },
  ],
  exports: [CONTACT_TEAM_NOTIFIER, IDENTITY_EMAIL_NOTIFIER, PERSON_RESOLVER, ACCOUNT_DIRECTORY],
})
export class DomainBridgesModule {}
