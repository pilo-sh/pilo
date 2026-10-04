import type { SecretCipher } from '@pilo-platform/encryption';
import type { EmailSettings } from '../domain/email-settings.js';
import { renderEmailTemplate } from '../domain/email-template.js';
import type { EmailTemplateContent, EmailVariables } from '../domain/notifications.types.js';
import type { EmailTransport } from './notifications.types.js';

// Renders and sends one email with the instance settings; shared by delivery and test sends.
export async function sendWithSettings(
  transport: EmailTransport,
  cipher: SecretCipher,
  settings: EmailSettings,
  to: string,
  template: EmailTemplateContent,
  variables: EmailVariables,
): Promise<void> {
  const state = settings.toState();
  const rendered = renderEmailTemplate(template, variables);
  await transport.send(
    {
      host: state.smtpHost,
      port: state.smtpPort,
      secure: state.smtpSecure,
      username: state.smtpUsername,
      password: state.encryptedSmtpPassword ? cipher.decrypt(state.encryptedSmtpPassword) : null,
    },
    { from: { address: state.fromAddress, name: state.fromName }, to, ...rendered },
  );
}
