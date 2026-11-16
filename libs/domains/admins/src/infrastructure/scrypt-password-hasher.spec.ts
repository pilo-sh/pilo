import { describe, expect, it } from 'vitest';
import { ScryptPasswordHasher } from './scrypt-password-hasher.js';

describe('ScryptPasswordHasher', () => {
  const hasher = new ScryptPasswordHasher();

  it('verifies the password it hashed, and no other', async () => {
    const hash = await hasher.hash('correct horse battery');
    expect(hash).toMatch(/^scrypt\$32768\$8\$1\$[\w-]{22}\$[\w-]{86}$/);
    await expect(hasher.verify('correct horse battery', hash)).resolves.toBe(true);
    await expect(hasher.verify('correct horse batterY', hash)).resolves.toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hasher.hash('same password')).not.toBe(await hasher.hash('same password'));
  });

  it('compares Unicode passwords in one normal form', async () => {
    const hash = await hasher.hash('café au lait!!');
    await expect(hasher.verify('café au lait!!', hash)).resolves.toBe(true);
  });

  it('refuses a hash it does not know', async () => {
    await expect(hasher.verify('anything', 'bcrypt$2b$10$abc')).resolves.toBe(false);
    await expect(hasher.verify('anything', '')).resolves.toBe(false);
  });
});
