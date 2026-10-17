import type { FindUsableCollections } from '@pilo-platform/data';
import { describe, expect, it, vi } from 'vitest';
import { DataScopeDirectory } from './data-scope-directory.js';

function directory() {
  const usableCollections = {
    execute: vi.fn(async (keys: readonly string[]) => keys.filter((key) => key === 'notes')),
  };
  return {
    usableCollections,
    directory: new DataScopeDirectory(usableCollections as unknown as FindUsableCollections),
  };
}

describe('DataScopeDirectory (ADR-014 § 5)', () => {
  it('recognizes data scopes by grammar alone, without looking up any collection', () => {
    const { directory: scopes, usableCollections } = directory();
    expect(scopes.isDataScope('data.notes.read')).toBe(true);
    expect(scopes.isDataScope('data.missing.write')).toBe(true);
    expect(scopes.isDataScope('data.notes.delete')).toBe(false);
    expect(scopes.isDataScope('users.act')).toBe(false);
    expect(usableCollections.execute).not.toHaveBeenCalled();
  });

  it('asks the data domain which collections are usable, once', async () => {
    const { directory: scopes, usableCollections } = directory();
    await expect(
      scopes.unusable(['data.notes.read', 'data.notes.write', 'data.missing.read']),
    ).resolves.toEqual(['data.missing.read']);
    expect(usableCollections.execute).toHaveBeenCalledTimes(1);
    expect(usableCollections.execute).toHaveBeenCalledWith(['notes', 'missing']);
  });
});
