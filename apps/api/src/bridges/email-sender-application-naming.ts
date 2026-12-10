import { type Database, scopedApplicationName } from '@pilo/database';
import type { ApplicationNaming } from '@pilo/identity';
import type { GetEmailSettings } from '@pilo/notifications';
import { FALLBACK_APPLICATION_DISPLAY_NAME } from '../api.constants.js';

// What the application calls itself, for the issuer an authenticator application shows beside a
// person's codes (#432): the sender name of its emails, which an admin sets (notifications
// domain), else the name the application was created with.
export class EmailSenderApplicationNaming implements ApplicationNaming {
  constructor(
    private readonly emailSettings: GetEmailSettings,
    private readonly db: Database,
  ) {}

  async displayName(): Promise<string> {
    const senderName = (await this.emailSettings.execute())?.toState().fromName?.trim();
    return (
      senderName || (await scopedApplicationName(this.db)) || FALLBACK_APPLICATION_DISPLAY_NAME
    );
  }
}
