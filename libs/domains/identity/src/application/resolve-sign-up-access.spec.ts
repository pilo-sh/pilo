import { describe, expect, it } from 'vitest';
import { ResolveSignUpAccess } from './resolve-sign-up-access.js';
import { InMemoryIdentitySettings, InMemorySignUpInvitations } from './testing.js';

function setup() {
  const settings = new InMemoryIdentitySettings();
  settings.state = { ...settings.state, signUpAccess: 'WAITLIST' };
  const invitations = new InMemorySignUpInvitations();
  invitations.emails.add('bob@example.com');
  return new ResolveSignUpAccess(settings, invitations);
}

describe('ResolveSignUpAccess (#497)', () => {
  it('grants an invited address, by password or a provider that verified it', async () => {
    const access = setup();
    await expect(access.execute({ email: 'bob@example.com' })).resolves.toBe('GRANTED');
    await expect(access.execute({ email: 'bob@example.com', emailVerified: true })).resolves.toBe(
      'GRANTED',
    );
  });

  it("gives the instance's access to an address a provider did not verify, invited or not", async () => {
    const access = setup();
    await expect(access.execute({ email: 'bob@example.com', emailVerified: false })).resolves.toBe(
      'WAITLIST',
    );
    await expect(access.execute({ email: 'eve@example.com' })).resolves.toBe('WAITLIST');
  });
});
