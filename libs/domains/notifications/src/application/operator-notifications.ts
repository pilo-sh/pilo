import { OperatorNotificationPreferences } from '../domain/operator-notification-preferences.js';
import type { OperatorNotificationChoices } from '../domain/notifications.types.js';
import type {
  Clock,
  OperatorNotificationPreferencesRepository,
  OperatorNotificationsView,
} from './notifications.types.js';

// The sales events the signed-in admin is told about by email (#544), in the current
// application: all off until they turn some on.
export class OperatorNotifications {
  constructor(
    private readonly preferences: OperatorNotificationPreferencesRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async get(adminId: string): Promise<OperatorNotificationsView> {
    const found = await this.preferences.find(adminId);
    return {
      events: (found ?? OperatorNotificationPreferences.none(adminId, this.clock())).toState()
        .events,
    };
  }

  // The events given change, the others stay.
  async update(
    adminId: string,
    events: Partial<OperatorNotificationChoices>,
  ): Promise<OperatorNotificationsView> {
    const now = this.clock();
    const preferences =
      (await this.preferences.find(adminId)) ?? OperatorNotificationPreferences.none(adminId, now);
    preferences.update(events, now);
    await this.preferences.save(preferences);
    return { events: preferences.toState().events };
  }
}
