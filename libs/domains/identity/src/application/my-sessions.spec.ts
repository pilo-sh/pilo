import { describe, expect, it } from 'vitest';
import { SessionNotFoundError } from '../domain/errors.js';
import { MySessions } from './my-sessions.js';
import { InMemoryIdentity, InMemoryIdentitySettings } from './testing.js';

const password = 'correct-horse-battery';

async function setup() {
  const identity = new InMemoryIdentity(() => new Date());
  const settings = new InMemoryIdentitySettings();
  const mine = new MySessions(identity, identity, settings);
  const signIn = async (email: string) => {
    const result = await identity.signInWithPassword(email, password);
    if (result.status !== 'signed-in') {
      throw new Error(result.status);
    }
    return result.session;
  };
  for (const email of ['ada@example.com', 'bob@example.com']) {
    await identity.createUnverifiedAccount({
      email,
      password,
      firstName: 'Someone',
      locale: 'fr',
      access: 'GRANTED',
    });
    const account = [...identity.accounts.values()].find((row) => row.email === email);
    identity.accounts.set(account!.id, { ...account!, emailVerified: true });
  }
  return { identity, settings, mine, signIn };
}

describe('the person’s own sessions (ADR-028 § 4)', () => {
  it('lists the open ones, newest first, the one in use marked', async () => {
    const { mine, signIn } = await setup();
    const first = await signIn('ada@example.com');
    const second = await signIn('ada@example.com');
    await signIn('bob@example.com');

    const listed = await mine.list({ sessionToken: first.token });
    expect(listed.map((session) => session.current)).toEqual([false, true]);
    expect(listed[0]).toMatchObject({
      mfa: false,
      approximateAddress: null,
      device: { browser: null, os: null },
    });
    expect((await mine.list({ sessionToken: second.token }))[0]?.current).toBe(true);
  });

  it('ends one of them, never another person’s, and tells why', async () => {
    const { identity, mine, signIn } = await setup();
    const ada = await signIn('ada@example.com');
    const other = await signIn('ada@example.com');
    const bob = await signIn('bob@example.com');
    const [otherId] = (await mine.list({ sessionToken: other.token }))
      .filter((session) => session.current)
      .map((session) => session.id);
    const [bobId] = (await mine.list({ sessionToken: bob.token })).map((session) => session.id);

    await expect(
      mine.revoke({ sessionToken: ada.token, sessionId: bobId ?? '' }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
    await expect(
      mine.revoke({ sessionToken: ada.token, sessionId: 'ses_unknown' }),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
    expect(await identity.findSession(bob.token)).not.toBeNull();

    await mine.revoke({ sessionToken: ada.token, sessionId: otherId ?? '' });
    expect(await identity.findSession(other.token)).toBeNull();
    expect(await identity.findSession(ada.token)).not.toBeNull();
    expect(identity.revocations).toEqual([
      { accountId: expect.any(String), sessionIds: [otherId], reason: 'revoked' },
    ]);
  });

  it('ends every other session and keeps the one in use', async () => {
    const { identity, mine, signIn } = await setup();
    const ada = await signIn('ada@example.com');
    await signIn('ada@example.com');
    await signIn('ada@example.com');
    const bob = await signIn('bob@example.com');

    await mine.revokeOthers({ sessionToken: ada.token });
    expect((await mine.list({ sessionToken: ada.token })).map((s) => s.current)).toEqual([true]);
    expect(await identity.findSession(bob.token)).not.toBeNull();
    expect(identity.revocations.at(-1)).toMatchObject({ reason: 'revoked' });
    expect(identity.revocations.at(-1)?.sessionIds).toHaveLength(2);
  });

  it('leaves out the sessions past the current lifetimes', async () => {
    const { identity, settings, mine, signIn } = await setup();
    const ada = await signIn('ada@example.com');
    const old = await signIn('ada@example.com');
    const stale = identity.sessions.get(old.token)!;
    const longAgo = new Date(Date.now() - 3 * 86_400_000);
    identity.sessions.set(old.token, { ...stale, lastActiveAt: longAgo, createdAt: longAgo });
    settings.state = {
      ...settings.state,
      sessions: { idleDays: 2, maxDays: null, extendAfterHours: 1 },
    };
    expect(await mine.list({ sessionToken: ada.token })).toHaveLength(1);
  });
});
