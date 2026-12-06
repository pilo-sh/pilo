import { describe, expect, it } from 'vitest';
import {
  EarlyAccessProfileAlreadyExistsError,
  EarlyAccessProfileNotFoundError,
  EarlyAccessRequestInvalidError,
} from '../domain/errors.js';
import { AddEarlyAccessProfile } from './add-early-access-profile.js';
import { ListEarlyAccessProfiles } from './list-early-access-profiles.js';
import { RemoveEarlyAccessProfile } from './remove-early-access-profile.js';
import { InMemoryEarlyAccessProfiles, InMemoryEarlyAccessSettings } from './testing.js';
import { UpdateEarlyAccessSettings } from './update-early-access-settings.js';

const now = new Date('2026-10-01T10:00:00Z');

describe('early access profile whitelist', () => {
  it('adds, lists and removes profiles', async () => {
    const profiles = new InMemoryEarlyAccessProfiles();
    await new AddEarlyAccessProfile(profiles, () => now).execute({ code: 'AGENCY' });
    const listed = await new ListEarlyAccessProfiles(profiles).execute();
    expect(listed.map((profile) => profile.toState())).toEqual([
      { code: 'AGENCY', createdAt: now },
    ]);
    await new RemoveEarlyAccessProfile(profiles).execute({ code: 'AGENCY' });
    expect(profiles.rows.size).toBe(0);
  });

  it('rejects duplicates, unknown codes and invalid codes', async () => {
    const profiles = new InMemoryEarlyAccessProfiles(['AGENCY']);
    const add = new AddEarlyAccessProfile(profiles, () => now);
    await expect(add.execute({ code: 'AGENCY' })).rejects.toThrow(
      EarlyAccessProfileAlreadyExistsError,
    );
    await expect(add.execute({ code: 'agency' })).rejects.toThrow(EarlyAccessRequestInvalidError);
    await expect(new RemoveEarlyAccessProfile(profiles).execute({ code: 'SMB' })).rejects.toThrow(
      EarlyAccessProfileNotFoundError,
    );
  });
});

describe('UpdateEarlyAccessSettings', () => {
  it('stores a valid referral link template', async () => {
    const settings = new InMemoryEarlyAccessSettings();
    await new UpdateEarlyAccessSettings(settings, () => now).execute({
      referralUrlTemplate: 'https://example.com/r/{code}',
    });
    expect(settings.state).toEqual({
      referralUrlTemplate: 'https://example.com/r/{code}',
      signUpUrl: null,
      updatedAt: now,
    });
  });

  it('rejects an invalid template', async () => {
    const settings = new InMemoryEarlyAccessSettings();
    await expect(
      new UpdateEarlyAccessSettings(settings, () => now).execute({ referralUrlTemplate: 'nope' }),
    ).rejects.toThrow(EarlyAccessRequestInvalidError);
    expect(settings.state.referralUrlTemplate).toBeNull();
  });
});
