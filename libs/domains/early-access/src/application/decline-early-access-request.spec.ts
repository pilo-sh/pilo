import { describe, expect, it } from 'vitest';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import {
  EarlyAccessRequestAlreadyInvitedError,
  EarlyAccessRequestNotFoundError,
} from '../domain/errors.js';
import {
  DeclineEarlyAccessRequest,
  DeleteEarlyAccessRequest,
} from './decline-early-access-request.js';
import { InviteEarlyAccessRequest } from './invite-early-access-request.js';
import { ListEarlyAccessRequests } from './list-early-access-requests.js';
import {
  InMemoryEarlyAccessRequests,
  InMemoryEarlyAccessSettings,
  RecordingEarlyAccessGranter,
  RecordingInvitationNotifier,
} from './testing.js';

const submittedAt = new Date('2026-10-01T10:00:00Z');
const declinedAt = new Date('2026-10-02T10:00:00Z');

function setup() {
  const requests = new InMemoryEarlyAccessRequests();
  for (const [id, email, code] of [
    ['ear_1', 'ada@example.com', 'aaaa1111'],
    ['ear_2', 'bob@example.com', 'bbbb2222'],
  ] as const) {
    const request = EarlyAccessRequest.submit({
      id,
      email,
      locale: 'fr',
      referralCode: code,
      now: submittedAt,
    });
    requests.rows.set(request.id, request.toState());
  }
  const notifier = new RecordingInvitationNotifier();
  return {
    requests,
    notifier,
    decline: new DeclineEarlyAccessRequest(requests, () => declinedAt),
    remove: new DeleteEarlyAccessRequest(requests),
    invite: new InviteEarlyAccessRequest(
      requests,
      new InMemoryEarlyAccessSettings(null, 'https://example.com/sign-up'),
      new RecordingEarlyAccessGranter(),
      notifier,
      () => declinedAt,
    ),
  };
}

describe('declining and deleting early access requests (#522)', () => {
  it('declines without sending anything, and may still invite later', async () => {
    const context = setup();
    const declined = await context.decline.execute({ requestId: 'ear_1' });
    expect(declined.status).toBe('declined');
    expect(context.requests.rows.get('ear_1')?.declinedAt).toEqual(declinedAt);
    expect(context.notifier.sent).toEqual([]);
    const listed = await new ListEarlyAccessRequests(context.requests).execute({
      status: 'declined',
      limit: 10,
    });
    expect(listed.items.map(({ request }) => request.id)).toEqual(['ear_1']);
    // Invited after all: the decline is forgotten, and an invited request is not declined.
    await context.invite.execute({ requestId: 'ear_1' });
    expect(context.requests.rows.get('ear_1')).toMatchObject({ declinedAt: null });
    await expect(context.decline.execute({ requestId: 'ear_1' })).rejects.toBeInstanceOf(
      EarlyAccessRequestAlreadyInvitedError,
    );
    await expect(context.decline.execute({ requestId: 'ear_x' })).rejects.toBeInstanceOf(
      EarlyAccessRequestNotFoundError,
    );
  });

  it('deletes a request and its personal data, once', async () => {
    const context = setup();
    await context.remove.execute({ requestId: 'ear_2' });
    expect(context.requests.rows.has('ear_2')).toBe(false);
    expect(await context.requests.findByEmail('bob@example.com')).toBeNull();
    await expect(context.remove.execute({ requestId: 'ear_2' })).rejects.toBeInstanceOf(
      EarlyAccessRequestNotFoundError,
    );
  });
});
