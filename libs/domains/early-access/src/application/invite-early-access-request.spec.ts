import { describe, expect, it } from 'vitest';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import {
  EarlyAccessRequestNotFoundError,
  EarlyAccessSignUpUrlMissingError,
} from '../domain/errors.js';
import { InviteEarlyAccessRequest } from './invite-early-access-request.js';
import { IsEarlyAccessInvited } from './is-early-access-invited.js';
import {
  InMemoryEarlyAccessRequests,
  InMemoryEarlyAccessSettings,
  RecordingEarlyAccessGranter,
  RecordingInvitationNotifier,
} from './testing.js';

const submittedAt = new Date('2026-10-01T10:00:00Z');
const firstInvite = new Date('2026-10-02T10:00:00Z');
const secondInvite = new Date('2026-10-03T10:00:00Z');
const signUpUrl = 'https://example.com/sign-up';

function setup(url: string | null = signUpUrl) {
  const requests = new InMemoryEarlyAccessRequests();
  const request = EarlyAccessRequest.submit({
    id: 'ear_1',
    email: 'Ada@Example.com',
    locale: 'fr',
    referralCode: 'aaaa1111',
    now: submittedAt,
  });
  requests.rows.set(request.id, request.toState());
  const granter = new RecordingEarlyAccessGranter();
  const notifier = new RecordingInvitationNotifier();
  let now = firstInvite;
  const invite = new InviteEarlyAccessRequest(
    requests,
    new InMemoryEarlyAccessSettings(null, url),
    granter,
    notifier,
    () => now,
  );
  return {
    requests,
    granter,
    notifier,
    invite,
    later: () => {
      now = secondInvite;
    },
  };
}

describe('InviteEarlyAccessRequest (#221)', () => {
  it('invites the address, grants its account and emails the sign-up link', async () => {
    const context = setup();
    await context.invite.execute({ requestId: 'ear_1' });

    expect(context.requests.rows.get('ear_1')?.invitedAt).toEqual(firstInvite);
    expect(context.granter.granted).toEqual(['ada@example.com']);
    expect(context.notifier.sent).toEqual([{ email: 'ada@example.com', locale: 'fr', signUpUrl }]);
    expect(
      await new IsEarlyAccessInvited(context.requests).execute({ email: ' ADA@example.com ' }),
    ).toBe(true);
  });

  it('resends the email when invited again, keeping the first date', async () => {
    const context = setup();
    await context.invite.execute({ requestId: 'ear_1' });
    context.later();
    await context.invite.execute({ requestId: 'ear_1' });

    expect(context.requests.rows.get('ear_1')).toMatchObject({
      invitedAt: firstInvite,
      updatedAt: secondInvite,
    });
    expect(context.notifier.sent).toHaveLength(2);
  });

  it('refuses without a sign-up URL, leaving the request pending', async () => {
    const context = setup(null);
    await expect(context.invite.execute({ requestId: 'ear_1' })).rejects.toThrow(
      EarlyAccessSignUpUrlMissingError,
    );
    expect(context.requests.rows.get('ear_1')?.invitedAt).toBeNull();
    expect(context.notifier.sent).toEqual([]);
  });

  it('refuses an unknown request', async () => {
    await expect(setup().invite.execute({ requestId: 'ear_unknown' })).rejects.toThrow(
      EarlyAccessRequestNotFoundError,
    );
  });

  it('says a pending, unknown or malformed address is not invited', async () => {
    const { requests } = setup();
    const invited = new IsEarlyAccessInvited(requests);
    expect(await invited.execute({ email: 'ada@example.com' })).toBe(false);
    expect(await invited.execute({ email: 'grace@example.com' })).toBe(false);
    expect(await invited.execute({ email: 'not an email' })).toBe(false);
  });
});
