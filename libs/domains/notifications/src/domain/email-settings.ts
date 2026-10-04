import {
  EMAIL_MAX_LENGTH,
  EMAIL_PATTERN,
  FROM_NAME_MAX_LENGTH,
  HOSTNAME_PATTERN,
  LINE_BREAK_PATTERN,
  LOCALE_PATTERN,
  SMTP_PORT_MAX,
  SMTP_PORT_MIN,
  SMTP_USERNAME_MAX_LENGTH,
} from './notifications.constants.js';
import type { ConfigureEmailSettings, EmailSettingsState } from './notifications.types.js';
import { EmailSettingsInvalidError } from './errors.js';

function assertSettings(input: ConfigureEmailSettings): void {
  if (!HOSTNAME_PATTERN.test(input.smtpHost)) {
    throw new EmailSettingsInvalidError('smtpHost must be a hostname or an IP address');
  }
  if (
    !Number.isInteger(input.smtpPort) ||
    input.smtpPort < SMTP_PORT_MIN ||
    input.smtpPort > SMTP_PORT_MAX
  ) {
    throw new EmailSettingsInvalidError(
      `smtpPort must be between ${SMTP_PORT_MIN} and ${SMTP_PORT_MAX}`,
    );
  }
  if (
    input.smtpUsername !== null &&
    (input.smtpUsername.length === 0 || input.smtpUsername.length > SMTP_USERNAME_MAX_LENGTH)
  ) {
    throw new EmailSettingsInvalidError('smtpUsername is invalid');
  }
  if (!EMAIL_PATTERN.test(input.fromAddress) || input.fromAddress.length > EMAIL_MAX_LENGTH) {
    throw new EmailSettingsInvalidError('fromAddress must be an email address');
  }
  if (
    input.fromName !== null &&
    (input.fromName.trim().length === 0 ||
      input.fromName.length > FROM_NAME_MAX_LENGTH ||
      LINE_BREAK_PATTERN.test(input.fromName))
  ) {
    throw new EmailSettingsInvalidError(
      `fromName must fit on one line and contain at most ${FROM_NAME_MAX_LENGTH} characters`,
    );
  }
  if (!LOCALE_PATTERN.test(input.defaultLocale)) {
    throw new EmailSettingsInvalidError(`Invalid defaultLocale "${input.defaultLocale}"`);
  }
}

// The instance's outgoing email settings (SMTP), managed through the admin API.
export class EmailSettings {
  private constructor(private readonly state: EmailSettingsState) {}

  static configure(input: ConfigureEmailSettings): EmailSettings {
    assertSettings(input);
    const { now, ...settings } = input;
    return new EmailSettings({ ...settings, updatedAt: now });
  }

  static restore(state: EmailSettingsState): EmailSettings {
    return new EmailSettings({ ...state });
  }

  get encryptedSmtpPassword(): string | null {
    return this.state.encryptedSmtpPassword;
  }

  get defaultLocale(): string {
    return this.state.defaultLocale;
  }

  toState(): EmailSettingsState {
    return { ...this.state };
  }
}
