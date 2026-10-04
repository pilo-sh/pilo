import { MAX_NOTIFICATION_RECIPIENTS } from './contact.constants.js';
import { normalizeEmail } from './contact-message.js';
import type { ContactSettingsState } from './contact.types.js';
import { ContactMessageInvalidError } from './errors.js';

// Contact settings of the instance, managed through the admin API. A new instance notifies
// nobody: messages are stored until recipients are configured.
export class ContactSettings {
  private constructor(private state: ContactSettingsState) {}

  static initial(): ContactSettings {
    return new ContactSettings({ notificationRecipients: [], updatedAt: null });
  }

  static restore(state: ContactSettingsState): ContactSettings {
    return new ContactSettings({
      ...state,
      notificationRecipients: [...state.notificationRecipients],
    });
  }

  changeNotificationRecipients(recipients: string[], now: Date): void {
    const normalized = [...new Set(recipients.map(normalizeEmail))];
    if (normalized.length > MAX_NOTIFICATION_RECIPIENTS) {
      throw new ContactMessageInvalidError(
        `At most ${MAX_NOTIFICATION_RECIPIENTS} notification recipients are allowed`,
      );
    }
    this.state = { notificationRecipients: normalized, updatedAt: now };
  }

  get notificationRecipients(): string[] {
    return [...this.state.notificationRecipients];
  }

  toState(): ContactSettingsState {
    return { ...this.state, notificationRecipients: [...this.state.notificationRecipients] };
  }
}
