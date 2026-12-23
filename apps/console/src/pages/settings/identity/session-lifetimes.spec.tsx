import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackends } from '@/testing/backends';
import { openConsole } from '@/testing/console';
import { readLifetimes, shortensSessions } from './identity.sessions';

afterEach(() => vi.unstubAllGlobals());

const SETTINGS = 'PUT /v1/admin/identity/settings';
const saved = (sessions: object) => ({
  status: 200,
  body: { signUpAccess: 'GRANTED', passwordResetUrlTemplate: null, sessions, updatedAt: null },
});

function owner() {
  return createBackends({ platformUrl: null, instanceSession: 'owner@example.test' });
}

async function openSessions(backends = owner()) {
  const view = await openConsole('/default/identity', backends);
  const card = (await screen.findByText('Sessions')).closest('form') as HTMLElement;
  return { view, card };
}

describe('the session lifetimes rules (ADR-028 § 5)', () => {
  it('takes the API bounds', () => {
    expect(readLifetimes({ idleDays: '30', maxDays: '', extendAfterHours: '24' })).toEqual({
      ok: true,
      lifetimes: { idleDays: 30, maxDays: null, extendAfterHours: 24 },
    });
    expect(readLifetimes({ idleDays: '0', maxDays: '', extendAfterHours: '24' })).toEqual({
      ok: false,
      fields: ['idleDays'],
    });
    expect(readLifetimes({ idleDays: '30', maxDays: '10', extendAfterHours: '24' })).toEqual({
      ok: false,
      fields: ['maxDays'],
    });
    // One idle day: use extends a session at most every 23 hours.
    expect(readLifetimes({ idleDays: '1', maxDays: '', extendAfterHours: '24' })).toEqual({
      ok: false,
      fields: ['extendAfterHours'],
    });
  });

  it('tells which changes end open sessions', () => {
    const stored = { idleDays: 30, maxDays: null, extendAfterHours: 24 };
    expect(shortensSessions(stored, { ...stored, idleDays: 7 })).toBe(true);
    expect(shortensSessions(stored, { ...stored, maxDays: 90 })).toBe(true);
    expect(shortensSessions(stored, { ...stored, idleDays: 60, extendAfterHours: 12 })).toBe(false);
    expect(shortensSessions({ ...stored, maxDays: 90 }, { ...stored, maxDays: 120 })).toBe(false);
  });
});

describe('the Sessions card', () => {
  it('saves a longer lifetime at once', async () => {
    const backends = owner();
    backends.fail(SETTINGS, saved({ idleDays: 60, maxDays: null, extendAfterHours: 24 }));
    const { view, card } = await openSessions(backends);
    const idle = within(card).getByLabelText('Inactivity limit, in days');
    await view.user.clear(idle);
    await view.user.type(idle, '60');
    await view.user.click(within(card).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(backends.callsTo(SETTINGS)).toHaveLength(1));
    expect(backends.callsTo(SETTINGS)[0]?.body).toEqual({
      signUpAccess: 'GRANTED',
      sessions: { idleDays: 60, maxDays: null, extendAfterHours: 24 },
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('warns before a limit that ends open sessions', async () => {
    const backends = owner();
    backends.fail(SETTINGS, saved({ idleDays: 30, maxDays: 90, extendAfterHours: 24 }));
    const { view, card } = await openSessions(backends);
    await view.user.type(within(card).getByLabelText('Maximum lifetime, in days'), '90');
    await view.user.click(within(card).getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/end at their next request/)).toBeTruthy();
    expect(backends.callsTo(SETTINGS)).toHaveLength(0);
    await view.user.click(within(dialog).getByRole('button', { name: 'Shorten sessions' }));
    await vi.waitFor(() => expect(backends.callsTo(SETTINGS)).toHaveLength(1));
    expect(backends.callsTo(SETTINGS)[0]?.body).toEqual({
      signUpAccess: 'GRANTED',
      sessions: { idleDays: 30, maxDays: 90, extendAfterHours: 24 },
    });
    await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('points at a value out of bounds without calling the API', async () => {
    const backends = owner();
    const { view, card } = await openSessions(backends);
    await view.user.type(within(card).getByLabelText('Maximum lifetime, in days'), '10');
    await view.user.click(within(card).getByRole('button', { name: 'Save' }));
    expect(
      await within(card).findByText(
        'Leave it empty, or enter a whole number of days from the inactivity limit to 365.',
      ),
    ).toBeTruthy();
    expect(backends.callsTo(SETTINGS)).toHaveLength(0);
  });
});
