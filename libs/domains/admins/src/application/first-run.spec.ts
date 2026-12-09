import { describe, expect, it, vi } from 'vitest';
import { AdminSetupClosedError } from '../domain/errors.js';
import type {
  AdminRepository,
  AdminSessionRepository,
  AdminSetupStore,
  PasswordHasher,
  SecretTokens,
} from './admins.types.js';
import { CompleteSetup } from './complete-setup.js';
import { GetSetupStatus } from './get-setup-status.js';

// An instance run through the operator API has no first run (ADR-022 § 5, #385).
const noAdmin = { hasAny: vi.fn(async () => false) } as unknown as AdminRepository;

describe('first run', () => {
  it('is offered while the instance has no admin', async () => {
    await expect(new GetSetupStatus(noAdmin).execute()).resolves.toEqual({ required: true });
  });

  it('is never offered on an operated instance, even without an admin', async () => {
    await expect(new GetSetupStatus(noAdmin, { closed: true }).execute()).resolves.toEqual({
      required: false,
    });
  });

  it('cannot be completed on an operated instance, whatever the token', async () => {
    const setup = { createOwner: vi.fn(async () => true) };
    const complete = new CompleteSetup(
      noAdmin,
      setup as unknown as AdminSetupStore,
      {} as AdminSessionRepository,
      { hash: vi.fn() } as unknown as PasswordHasher,
      {} as SecretTokens,
      { consume: vi.fn(async () => undefined) } as never,
      () => new Date('2026-12-09T03:00:00.000Z'),
      { closed: true },
    );
    await expect(
      complete.execute({
        token: 'any-token',
        email: 'owner@example.test',
        name: 'Owner',
        password: 'a long enough password',
        clientIp: '203.0.113.7',
      }),
    ).rejects.toBeInstanceOf(AdminSetupClosedError);
    expect(setup.createOwner).not.toHaveBeenCalled();
  });
});
