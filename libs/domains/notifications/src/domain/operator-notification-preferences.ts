import { OPERATOR_NOTIFICATION_EVENTS } from './notifications.constants.js';
import type {
  OperatorNotificationChoices,
  OperatorNotificationEvent,
  OperatorNotificationPreferencesState,
} from './notifications.types.js';

// The sales events one admin of the application is told about by email (#544): none until they
// turn some on. An event added later stays off for everyone.
export class OperatorNotificationPreferences {
  private constructor(private readonly state: OperatorNotificationPreferencesState) {}

  static none(adminId: string, now: Date): OperatorNotificationPreferences {
    return new OperatorNotificationPreferences({ adminId, events: allOff(), updatedAt: now });
  }

  static restore(state: {
    adminId: string;
    events: Partial<Record<string, boolean>>;
    updatedAt: Date;
  }): OperatorNotificationPreferences {
    return new OperatorNotificationPreferences({
      adminId: state.adminId,
      events: choicesOf(state.events),
      updatedAt: state.updatedAt,
    });
  }

  get adminId(): string {
    return this.state.adminId;
  }

  receives(event: OperatorNotificationEvent): boolean {
    return this.state.events[event];
  }

  // The events given change; the others stay as they were.
  update(events: Partial<OperatorNotificationChoices>, now: Date): void {
    this.state.events = choicesOf(events, this.state.events);
    this.state.updatedAt = now;
  }

  toState(): OperatorNotificationPreferencesState {
    return { ...this.state, events: { ...this.state.events } };
  }
}

export function isOperatorNotificationEvent(value: string): value is OperatorNotificationEvent {
  return (OPERATOR_NOTIFICATION_EVENTS as readonly string[]).includes(value);
}

function allOff(): OperatorNotificationChoices {
  return Object.fromEntries(
    OPERATOR_NOTIFICATION_EVENTS.map((event) => [event, false]),
  ) as OperatorNotificationChoices;
}

// Known events only, each a boolean; the rest from `base` (all off by default).
function choicesOf(
  events: Partial<Record<string, boolean>>,
  base: OperatorNotificationChoices = allOff(),
): OperatorNotificationChoices {
  return Object.fromEntries(
    OPERATOR_NOTIFICATION_EVENTS.map((event) => [event, events[event] ?? base[event]]),
  ) as OperatorNotificationChoices;
}
