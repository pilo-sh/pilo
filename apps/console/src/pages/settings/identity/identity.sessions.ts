import {
  HOURS_PER_DAY,
  SESSION_EXTEND_AFTER_MAX_HOURS,
  SESSION_LIFETIME_MAX_DAYS,
} from './identity.constants';
import type {
  SessionLifetimeField,
  SessionLifetimes,
  SessionLifetimesForm,
  SessionLifetimesReading,
} from './identity.types';

export function lifetimesForm(lifetimes: SessionLifetimes): SessionLifetimesForm {
  return {
    idleDays: String(lifetimes.idleDays),
    maxDays: lifetimes.maxDays === null ? '' : String(lifetimes.maxDays),
    extendAfterHours: String(lifetimes.extendAfterHours),
  };
}

function wholeNumber(raw: string): number | null {
  const value = raw.trim();
  return /^\d+$/.test(value) ? Number(value) : null;
}

function within(value: number | null, min: number, max: number): value is number {
  return value !== null && value >= min && value <= max;
}

// The most hours between two extensions: a session used within its idle time is always extended
// before it ends.
export function longestExtension(idleDays: number | null): number {
  if (idleDays === null || idleDays < 1) return SESSION_EXTEND_AFTER_MAX_HOURS;
  return Math.min(SESSION_EXTEND_AFTER_MAX_HOURS, idleDays * HOURS_PER_DAY - 1);
}

// The API's bounds (ADR-028 § 5), checked before sending so the card points at the field.
export function readLifetimes(form: SessionLifetimesForm): SessionLifetimesReading {
  const idleDays = wholeNumber(form.idleDays);
  const maxDays = form.maxDays.trim() === '' ? null : wholeNumber(form.maxDays);
  const extendAfterHours = wholeNumber(form.extendAfterHours);
  const idleValid = within(idleDays, 1, SESSION_LIFETIME_MAX_DAYS);
  const fields: SessionLifetimeField[] = [];
  if (!idleValid) fields.push('idleDays');
  if (
    form.maxDays.trim() !== '' &&
    !within(maxDays, idleValid ? idleDays : 1, SESSION_LIFETIME_MAX_DAYS)
  ) {
    fields.push('maxDays');
  }
  if (!within(extendAfterHours, 1, longestExtension(idleValid ? idleDays : null))) {
    fields.push('extendAfterHours');
  }
  if (fields.length || idleDays === null || extendAfterHours === null) return { ok: false, fields };
  return { ok: true, lifetimes: { idleDays, maxDays, extendAfterHours } };
}

// Whether new lifetimes end some open sessions at their next request: a shorter idle time, or a
// maximum that is new or shorter.
export function shortensSessions(stored: SessionLifetimes, next: SessionLifetimes): boolean {
  if (next.idleDays < stored.idleDays) return true;
  if (next.maxDays === null) return false;
  return stored.maxDays === null || next.maxDays < stored.maxDays;
}

export function sameLifetimes(a: SessionLifetimes, b: SessionLifetimes): boolean {
  return (
    a.idleDays === b.idleDays &&
    a.maxDays === b.maxDays &&
    a.extendAfterHours === b.extendAfterHours
  );
}
