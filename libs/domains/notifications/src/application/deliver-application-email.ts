import type { SecretCipher } from '@pilo/encryption';
import { EmailNotConfiguredError } from '../domain/errors.js';
import type { ApplicationEmail } from '../domain/notifications.types.js';
import { sendContent } from './email-sender.js';
import type {
  ApplicationEmailJob,
  EmailSettingsRepository,
  EmailTransport,
} from './notifications.types.js';

// Worker side: sends the application's email as it was written. `{{…}}` in it is text, not a
// template.
export class DeliverApplicationEmail {
  constructor(
    private readonly settings: EmailSettingsRepository,
    private readonly transport: EmailTransport,
    private readonly cipher: SecretCipher,
  ) {}

  async execute(job: ApplicationEmailJob): Promise<void> {
    const { to, ...content } = JSON.parse(this.cipher.decrypt(job.sealed)) as ApplicationEmail;
    const settings = await this.settings.get();
    if (!settings) {
      throw new EmailNotConfiguredError();
    }
    await sendContent(this.transport, this.cipher, settings, to, content);
  }
}
