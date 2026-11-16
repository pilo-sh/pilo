import {
  ADMIN_SESSION_IDLE_MS,
  ADMIN_SESSION_LIFETIME_MS,
  ADMIN_SESSION_TOUCH_INTERVAL_MS,
} from './admins.constants.js';
import type { AdminSessionState } from './admins.types.js';

// A signed-in admin's console session: it ends when idle for too long, and in any case at its
// absolute expiry.
export class AdminSession {
  private constructor(private state: AdminSessionState) {}

  static open(input: { id: string; adminId: string; tokenHash: string; now: Date }): AdminSession {
    return new AdminSession({
      id: input.id,
      adminId: input.adminId,
      tokenHash: input.tokenHash,
      createdAt: input.now,
      lastSeenAt: input.now,
      expiresAt: new Date(input.now.getTime() + ADMIN_SESSION_LIFETIME_MS),
    });
  }

  static restore(state: AdminSessionState): AdminSession {
    return new AdminSession({ ...state });
  }

  get id(): string {
    return this.state.id;
  }

  get adminId(): string {
    return this.state.adminId;
  }

  get expiresAt(): Date {
    return this.state.expiresAt;
  }

  isActive(now: Date): boolean {
    return (
      now < this.state.expiresAt &&
      now.getTime() - this.state.lastSeenAt.getTime() < ADMIN_SESSION_IDLE_MS
    );
  }

  // Records the use of the session, at most once per interval. True when it changed.
  touch(now: Date): boolean {
    if (now.getTime() - this.state.lastSeenAt.getTime() < ADMIN_SESSION_TOUCH_INTERVAL_MS) {
      return false;
    }
    this.state = { ...this.state, lastSeenAt: now };
    return true;
  }

  toState(): AdminSessionState {
    return { ...this.state };
  }
}
