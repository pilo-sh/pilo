import { describe, expect, it } from 'vitest';
import { ListAccounts } from './list-accounts.js';
import { InMemoryIdentity } from './testing.js';

const now = new Date('2026-10-05T10:00:00.000Z');

async function setup() {
  const identity = new InMemoryIdentity(() => now);
  for (const [email, access] of [
    ['ada@example.com', 'GRANTED'],
    ['adam@example.com', 'WAITLIST'],
    ['bob@example.com', 'GRANTED'],
  ] as const) {
    await identity.createUnverifiedAccount({
      email,
      password: 'secret-password',
      firstName: email.split('@')[0] ?? '',
      locale: 'en',
      access,
    });
  }
  return { identity, list: new ListAccounts(identity) };
}

const emails = (page: Awaited<ReturnType<ListAccounts['execute']>>) =>
  page.items.map((item) => item.account.toState().email);

describe('ListAccounts', () => {
  it('lists accounts newest first, by email prefix and access, with their sign-in methods', async () => {
    const { list } = await setup();
    const all = await list.execute({});
    expect(emails(all)).toEqual(['bob@example.com', 'adam@example.com', 'ada@example.com']);
    expect(all.items[0]?.signInMethods).toEqual(['password']);
    expect(all.next).toBeNull();
    expect(emails(await list.execute({ query: ' ADA' }))).toEqual([
      'adam@example.com',
      'ada@example.com',
    ]);
    expect(emails(await list.execute({ query: 'ada', access: 'WAITLIST' }))).toEqual([
      'adam@example.com',
    ]);
  });

  it('pages with the last id of the previous page', async () => {
    const { list } = await setup();
    const first = await list.execute({ limit: 2 });
    expect(emails(first)).toEqual(['bob@example.com', 'adam@example.com']);
    const second = await list.execute({ limit: 2, before: first.next ?? undefined });
    expect(emails(second)).toEqual(['ada@example.com']);
    expect(second.next).toBeNull();
  });

  it('gives when the address was verified and the last sign-in', async () => {
    const { identity, list } = await setup();
    await identity.verifyEmailCode('ada@example.com', identity.sentCodes[0] ?? '');
    const ada = (await list.execute({ query: 'ada@' })).items[0]?.account.toState();
    expect(ada).toMatchObject({ emailVerifiedAt: now, lastSignedInAt: now });
    const bob = (await list.execute({ query: 'bob' })).items[0]?.account.toState();
    expect(bob).toMatchObject({ emailVerifiedAt: null, lastSignedInAt: null });
  });

  it('keeps active or suspended accounts', async () => {
    const { identity, list } = await setup();
    const bob = (await list.execute({ query: 'bob' })).items[0]?.account;
    if (!bob) {
      throw new Error('expected Bob');
    }
    bob.suspend(now);
    await identity.saveStanding(bob);
    expect(emails(await list.execute({ status: 'SUSPENDED' }))).toEqual(['bob@example.com']);
    expect(emails(await list.execute({ status: 'ACTIVE' }))).toEqual([
      'adam@example.com',
      'ada@example.com',
    ]);
  });
});
