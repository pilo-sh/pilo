import { describe, expect, it } from 'vitest';
import { Admin } from '../domain/admin.js';
import { AdminKey } from '../domain/admin-key.js';
import type { AdminKeyState, AdminRole } from '../domain/admins.types.js';
import {
  AdminKeyInvalidError,
  AdminKeyNotFoundError,
  AdminKeyScopeNotGrantableError,
} from '../domain/errors.js';
import type {
  AdminApplication,
  AdminApplicationDirectory,
  AdminKeyRepository,
  AdminKeySecrets,
  AdminRepository,
} from './admins.types.js';
import { AuthenticateAdminKey } from './authenticate-admin-key.js';
import { CreateAdminKey } from './create-admin-key.js';
import { ListAdminKeys } from './list-admin-keys.js';
import { RevokeAdminKey } from './revoke-admin-key.js';

const APP = 'app_00000000000000000000000000';
const OTHER = 'app_70000000000000000000000000';
const start = new Date('2026-12-01T10:00:00.000Z');

// The keys of every application, as the database holds them; the current application is APP.
class InMemoryAdminKeys implements AdminKeyRepository {
  readonly rows = new Map<string, { state: AdminKeyState; applicationId: string }>();
  touched = 0;

  async insert(adminKey: AdminKey) {
    this.rows.set(adminKey.id, { state: adminKey.toState(), applicationId: APP });
  }

  async findById(id: string) {
    const row = this.rows.get(id);
    return row && row.applicationId === APP ? AdminKey.restore(row.state) : null;
  }

  async findByHash(hash: string) {
    const row = [...this.rows.values()].find((candidate) => candidate.state.hash === hash);
    return row ? { adminKey: AdminKey.restore(row.state), applicationId: row.applicationId } : null;
  }

  async list() {
    return [...this.rows.values()]
      .filter((row) => row.applicationId === APP)
      .map((row) => AdminKey.restore(row.state))
      .toReversed();
  }

  async listMadeBy(createdBy: string, origin: AdminKeyState['origin']) {
    return (await this.list()).filter(
      (adminKey) => adminKey.createdBy === createdBy && adminKey.origin === origin,
    );
  }

  async update(adminKey: AdminKey) {
    const row = this.rows.get(adminKey.id)!;
    this.rows.set(adminKey.id, { ...row, state: adminKey.toState() });
  }

  async touchLastUsed(id: string, _applicationId: string, now: Date, staleBefore: Date) {
    const row = this.rows.get(id);
    if (row && (row.state.lastUsedAt === null || row.state.lastUsedAt < staleBefore)) {
      this.touched += 1;
      row.state = { ...row.state, lastUsedAt: now };
    }
  }
}

// Each person's role in each application, as the effective read gives it (ADR-022 § 9).
class InMemoryRoles implements AdminApplicationDirectory {
  readonly roles = new Map<string, Map<string, AdminRole>>();

  set(adminId: string, applicationId: string, role: AdminRole | null) {
    const own = this.roles.get(adminId) ?? new Map<string, AdminRole>();
    if (role === null) {
      own.delete(applicationId);
    } else {
      own.set(applicationId, role);
    }
    this.roles.set(adminId, own);
  }

  async listFor(adminId: string): Promise<AdminApplication[]> {
    return [...(this.roles.get(adminId) ?? new Map<string, AdminRole>()).entries()].map(
      ([id, role]) => ({ id, slug: id, name: id, role, isDefault: id === APP }),
    );
  }
}

const person = (id: string, role: AdminRole) =>
  Admin.restore({
    id,
    email: `${id}@example.test`,
    name: id,
    role,
    passwordHash: null,
    externalId: id,
    createdAt: start,
    updatedAt: start,
    lastSignedInAt: null,
  });

// The admins of APP with their role there, and every admin of the instance.
class InMemoryAdmins implements Pick<AdminRepository, 'list' | 'findById'> {
  constructor(
    private readonly roles: InMemoryRoles,
    private readonly known: Set<string>,
  ) {}

  async list() {
    return [...this.roles.roles.entries()]
      .filter(([, applications]) => applications.has(APP))
      .map(([id, applications]) => person(id, applications.get(APP)!));
  }

  async findById(id: string) {
    return this.known.has(id) ? person(id, 'read-only') : null;
  }
}

function setup() {
  let now = start;
  const clock = () => now;
  const keys = new InMemoryAdminKeys();
  const secrets = new FakeAdminKeySecrets();
  const roles = new InMemoryRoles();
  roles.set('adm_owner', APP, 'owner');
  roles.set('adm_admin', APP, 'admin');
  const admins = new InMemoryAdmins(roles, new Set(['adm_owner', 'adm_admin']));
  return {
    keys,
    roles,
    secrets,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    create: new CreateAdminKey(keys, secrets, clock),
    authenticate: new AuthenticateAdminKey(keys, secrets, roles, clock),
    list: new ListAdminKeys(keys, admins as unknown as AdminRepository),
    revoke: new RevokeAdminKey(keys, clock),
  };
}

// What each role may give a key, as the caller computes it (presentation: admin-key-scopes).
const GRANTABLE: Record<AdminRole, string[]> = {
  owner: ['admin.catalog.read', 'admin.catalog.write', 'admin.billing.read', 'admin.audit.read'],
  admin: ['admin.catalog.read', 'admin.catalog.write', 'admin.billing.read', 'admin.audit.read'],
  'read-only': ['admin.catalog.read', 'admin.billing.read'],
};
const grantable = (role: AdminRole) => GRANTABLE[role];

// Secrets in the real format, hashed so that a test reads the hash it expects; the comparison
// counts its calls.
class FakeAdminKeySecrets implements AdminKeySecrets {
  private sequence = 0;
  comparisons = 0;

  generate() {
    this.sequence += 1;
    const secret = `pak_${String(this.sequence).padStart(40, '0')}`;
    return { secret, prefix: secret.slice(0, 12), hash: this.hash(secret) };
  }

  hash(secret: string) {
    return `hash(${secret})`;
  }

  matches(secret: string, hash: string) {
    this.comparisons += 1;
    return this.hash(secret) === hash;
  }
}

describe('admin key use cases (ADR-024)', () => {
  it('returns the secret once, in its own format, and stores only its hash', async () => {
    const { create, keys } = setup();
    const { adminKey, secret } = await create.execute({
      name: ' MCP ',
      scopes: ['admin.catalog.read'],
      createdBy: 'adm_admin',
      grantableScopes: grantable('admin'),
    });
    const stored = keys.rows.get(adminKey.id)!.state;
    expect(adminKey.id).toMatch(/^adk_/);
    expect(stored).toMatchObject({
      name: 'MCP',
      prefix: secret.slice(0, 12),
      scopes: ['admin.catalog.read'],
      createdBy: 'adm_admin',
      expiresAt: null,
      lastUsedAt: null,
      revokedAt: null,
    });
    expect(stored.hash).toBe(`hash(${secret})`);
    expect(JSON.stringify(stored)).not.toContain(`"${secret}"`);
  });

  it("holds the read scopes of its creator's role when none is named", async () => {
    const { create } = setup();
    const { adminKey } = await create.execute({
      name: 'Read',
      createdBy: 'adm_admin',
      grantableScopes: grantable('admin'),
    });
    const { scopes } = adminKey.toState();
    expect(scopes).toEqual(['admin.catalog.read', 'admin.billing.read', 'admin.audit.read']);
  });

  it("refuses a scope beyond its creator's role, whoever calls, and stores nothing", async () => {
    const { create, keys } = setup();
    await expect(
      create.execute({
        name: 'Too much',
        scopes: ['admin.catalog.read', 'admin.catalog.write'],
        createdBy: 'adm_ro',
        grantableScopes: grantable('read-only'),
      }),
    ).rejects.toThrow(AdminKeyScopeNotGrantableError);
    await expect(
      create.execute({
        name: 'Refused',
        scopes: ['admin.admins.manage'],
        createdBy: 'adm_owner',
        grantableScopes: grantable('owner'),
      }),
    ).rejects.toThrow(/admin\.admins\.manage/);
    expect(keys.rows.size).toBe(0);
  });

  it('requires a name, a scope, and an expiry in the future', async () => {
    const { create } = setup();
    for (const input of [
      { name: ' ', scopes: ['admin.catalog.read'] },
      { name: 'x', scopes: [] },
      { name: 'x', scopes: ['admin.catalog.read'], expiresAt: start },
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        create.execute({ ...input, createdBy: 'adm_admin', grantableScopes: grantable('admin') }),
      ).rejects.toThrow(AdminKeyInvalidError);
    }
  });

  it("authenticates a usable key with its creator's role now, and nothing else", async () => {
    const { create, authenticate, roles, revoke } = setup();
    const { adminKey, secret } = await create.execute({
      name: 'CI',
      scopes: ['admin.catalog.read', 'admin.catalog.write'],
      createdBy: 'adm_admin',
      grantableScopes: grantable('admin'),
    });
    expect(await authenticate.execute({ secret })).toMatchObject({
      applicationId: APP,
      creatorRole: 'admin',
    });
    // Named for its own application: the same; for another one: unknown.
    expect(await authenticate.execute({ secret, applicationId: APP })).not.toBeNull();
    expect(await authenticate.execute({ secret, applicationId: OTHER })).toBeNull();
    // A wrong or altered secret, another key format.
    expect(await authenticate.execute({ secret: `${secret.slice(0, -1)}0` })).toBeNull();
    expect(await authenticate.execute({ secret: 'sk_anything' })).toBeNull();
    // Demoted: still known, under the new role (the guard narrows its scopes).
    roles.set('adm_admin', APP, 'read-only');
    expect((await authenticate.execute({ secret }))?.creatorRole).toBe('read-only');
    // A role in another application gives nothing here.
    roles.set('adm_admin', APP, null);
    roles.set('adm_admin', OTHER, 'owner');
    expect(await authenticate.execute({ secret })).toBeNull();
    roles.set('adm_admin', APP, 'admin');
    await revoke.execute({ id: adminKey.id });
    expect(await authenticate.execute({ secret })).toBeNull();
  });

  it('refuses an expired key', async () => {
    const { create, authenticate, advance } = setup();
    const { secret } = await create.execute({
      name: 'Short',
      scopes: ['admin.catalog.read'],
      expiresAt: new Date(start.getTime() + 60_000),
      createdBy: 'adm_admin',
      grantableScopes: grantable('admin'),
    });
    expect(await authenticate.execute({ secret })).not.toBeNull();
    advance(60_000);
    expect(await authenticate.execute({ secret })).toBeNull();
  });

  it('compares the stored hash again, never trusting the row found', async () => {
    const { create, authenticate, keys, secrets } = setup();
    const { adminKey, secret } = await create.execute({
      name: 'CI',
      scopes: ['admin.catalog.read'],
      createdBy: 'adm_admin',
      grantableScopes: grantable('admin'),
    });
    // A repository answering a row whose hash is not the secret's: refused.
    const row = keys.rows.get(adminKey.id)!;
    const original = keys.findByHash.bind(keys);
    keys.findByHash = async () => ({
      adminKey: AdminKey.restore({ ...row.state, hash: '0'.repeat(64) }),
      applicationId: APP,
    });
    expect(await authenticate.execute({ secret })).toBeNull();
    keys.findByHash = original;
    expect(await authenticate.execute({ secret })).not.toBeNull();
    expect(secrets.comparisons).toBe(2);
  });

  it('refreshes lastUsedAt at most every five minutes, and not for a refused key', async () => {
    const { create, authenticate, keys, advance, roles } = setup();
    const { adminKey, secret } = await create.execute({
      name: 'CI',
      scopes: ['admin.catalog.read'],
      createdBy: 'adm_admin',
      grantableScopes: grantable('admin'),
    });
    await authenticate.execute({ secret });
    const first = keys.rows.get(adminKey.id)!.state.lastUsedAt;
    expect(first).toEqual(start);
    advance(60_000);
    await authenticate.execute({ secret });
    expect(keys.rows.get(adminKey.id)!.state.lastUsedAt).toEqual(first);
    advance(5 * 60_000);
    roles.set('adm_admin', APP, null);
    await authenticate.execute({ secret });
    await authenticate.execute({ secret, applicationId: OTHER });
    expect(keys.touched).toBe(1);
    roles.set('adm_admin', APP, 'admin');
    await authenticate.execute({ secret });
    expect(keys.touched).toBe(2);
  });

  it('lists the keys with their creator and role now, and revokes one alone', async () => {
    const { create, list, revoke, roles, keys } = setup();
    const made = [];
    for (const createdBy of ['adm_owner', 'adm_admin']) {
      // oxlint-disable-next-line no-await-in-loop
      made.push(
        await create.execute({
          name: createdBy,
          scopes: ['admin.catalog.read'],
          createdBy,
          grantableScopes: grantable('admin'),
        }),
      );
    }
    // A key of another application: never listed, never revoked from here.
    keys.rows.set('adk_other', {
      state: { ...made[0]!.adminKey.toState(), id: 'adk_other', hash: 'h' },
      applicationId: OTHER,
    });
    roles.set('adm_admin', APP, null);
    const listed = await list.execute();
    expect(
      listed.map(({ adminKey, creator, creatorRole }) => [adminKey.id, creator?.id, creatorRole]),
    ).toEqual([
      [made[1]!.adminKey.id, 'adm_admin', null],
      [made[0]!.adminKey.id, 'adm_owner', 'owner'],
    ]);
    await expect(revoke.execute({ id: 'adk_other' })).rejects.toThrow(AdminKeyNotFoundError);
    await revoke.execute({ id: made[0]!.adminKey.id });
    expect(keys.rows.get(made[0]!.adminKey.id)!.state.revokedAt).toEqual(start);
    expect(keys.rows.get(made[1]!.adminKey.id)!.state.revokedAt).toBeNull();
  });
});

describe('AdminKey', () => {
  it('uses its own scopes within those given only, never more', () => {
    const key = AdminKey.create({
      id: 'adk_1',
      name: 'k',
      prefix: 'pak_x',
      hash: 'h',
      scopes: ['admin.catalog.read', 'admin.catalog.write', 'admin.catalog.read'],
      createdBy: 'adm_1',
      now: start,
    });
    expect(key.toState().scopes).toEqual(['admin.catalog.read', 'admin.catalog.write']);
    expect(key.scopesWithin(['admin.catalog.read', 'admin.billing.read'])).toEqual([
      'admin.catalog.read',
    ]);
    expect(AdminKey.restore({ ...key.toState(), scopes: [] }).scopesWithin(['x'])).toEqual([]);
  });
});
