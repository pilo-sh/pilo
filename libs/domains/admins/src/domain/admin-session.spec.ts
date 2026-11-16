import { describe, expect, it } from 'vitest';
import { AdminSession } from './admin-session.js';
import {
  ADMIN_SESSION_IDLE_MS,
  ADMIN_SESSION_LIFETIME_MS,
  ADMIN_SESSION_TOUCH_INTERVAL_MS,
} from './admins.constants.js';

const start = new Date('2026-11-16T09:00:00.000Z');
const at = (ms: number) => new Date(start.getTime() + ms);
const open = () => AdminSession.open({ id: 'ads_1', adminId: 'adm_1', tokenHash: 'h', now: start });

describe('AdminSession', () => {
  it('ends after its idle time without a request', () => {
    const session = open();
    expect(session.isActive(at(ADMIN_SESSION_IDLE_MS - 1))).toBe(true);
    expect(session.isActive(at(ADMIN_SESSION_IDLE_MS))).toBe(false);
  });

  it('stays active while used, until its absolute expiry', () => {
    const session = open();
    for (
      let elapsed = 0;
      elapsed < ADMIN_SESSION_LIFETIME_MS;
      elapsed += ADMIN_SESSION_IDLE_MS / 2
    ) {
      expect(session.isActive(at(elapsed))).toBe(true);
      session.touch(at(elapsed));
    }
    expect(session.isActive(at(ADMIN_SESSION_LIFETIME_MS))).toBe(false);
    expect(session.expiresAt).toEqual(at(ADMIN_SESSION_LIFETIME_MS));
  });

  it('records its use at most once per interval', () => {
    const session = open();
    expect(session.touch(at(ADMIN_SESSION_TOUCH_INTERVAL_MS - 1))).toBe(false);
    expect(session.touch(at(ADMIN_SESSION_TOUCH_INTERVAL_MS))).toBe(true);
    expect(session.toState().lastSeenAt).toEqual(at(ADMIN_SESSION_TOUCH_INTERVAL_MS));
  });
});
