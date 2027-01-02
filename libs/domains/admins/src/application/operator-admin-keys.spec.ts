import { describe, expect, it } from 'vitest';
import { Admin } from '../domain/admin.js';
import { AdminKey } from '../domain/admin-key.js';
import type { AdminKeyOrigin, AdminKeyState, AdminRole } from '../domain/admins.types.js';
import {
  AdminKeyGrantTakenError,
  AdminKeyInvalidError,
  AdminKeyNotFoundError,
  AdminKeyScopeNotGrantableError,
  ApplicationNotFoundError,
  PrincipalNotFoundError,
} from '../domain/errors.js';
import type {
  AdminKeyRepository,
  AdminKeySecrets,
  ApplicationScope,
  PrincipalApplications,
} from './admins.types.js';
import { CreateAdminKey } from './create-admin-key.js';
import { ListPrincipalAdminKeys } from './list-principal-admin-keys.js';
import { MakePrincipalAdminKey } from './make-principal-admin-key.js';
import { RevokePrincipalAdminKey } from './revoke-principal-admin-key.js';

const APP = 'app_00000000000000000000000000';
const OTHER = 'app_70000000000000000000000000';
const start = new Date('2027-01-02T10:00:00.000Z');

// What each role may give a key, reduced to three scopes.
const SCOPES: Record<AdminRole, string[]> = {
  owner: ['admin.catalog.read', 'admin.catalog.write', 'admin.billing.read'],
  admin: ['admin.catalog.read', 'admin.catalog.write', 'admin.billing.read'],
  'read-only': ['admin.catalog.read', 'admin.billing.read'],
};

const scopesOf = (role: AdminRole) => SCOPES[role];

// The application the database reads for, as row level security does.
class FakeScope implements ApplicationScope {
  current: string | undefined;

  async run<T>(applicationId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.current;
    this.current = applicationId;
    try {
      return await work();
    } finally {
      this.current = previous;
    }
  }
}

// Every application's keys, each statement seeing the scoped application's only, with the unique
// grant per application the table holds.
class ScopedAdminKeys implements AdminKeyRepository {
  readonly rows: { state: AdminKeyState; applicationId: string }[] = [];

  constructor(private readonly scope: FakeScope) {}

  private application(): string {
    if (!this.scope.current) throw new Error('no application in scope');
    return this.scope.current;
  }

  private visible() {
    const applicationId = this.application();
    return this.rows.filter((row) => row.applicationId === applicationId);
  }

  async insert(adminKey: AdminKey) {
    const state = adminKey.toState();
    const applicationId = this.application();
    if (
      state.grantId !== null &&
      this.rows.some(
        (row) => row.applicationId === applicationId && row.state.grantId === state.grantId,
      )
    ) {
      throw new AdminKeyGrantTakenError(state.grantId);
    }
    this.rows.push({ state, applicationId });
  }

  async findById(id: string) {
    const row = this.visible().find((candidate) => candidate.state.id === id);
    return row ? AdminKey.restore(row.state) : null;
  }

  async findByHash(): Promise<null> {
    return null;
  }

  async list() {
    return this.visible()
      .map((row) => AdminKey.restore(row.state))
      .toReversed();
  }

  async listMadeBy(createdBy: string, origin: AdminKeyOrigin) {
    return (await this.list()).filter(
      (adminKey) => adminKey.createdBy === createdBy && adminKey.origin === origin,
    );
  }

  async update(adminKey: AdminKey) {
    const row = this.visible().find((candidate) => candidate.state.id === adminKey.id)!;
    row.state = adminKey.toState();
  }

  async touchLastUsed() {}
}

class FakeSecrets implements AdminKeySecrets {
  private sequence = 0;

  generate() {
    this.sequence += 1;
    const secret = `pak_${String(this.sequence).padStart(40, '0')}`;
    return { secret, prefix: secret.slice(0, 12), hash: `hash(${secret})` };
  }

  hash(secret: string) {
    return `hash(${secret})`;
  }

  matches(secret: string, hash: string) {
    return this.hash(secret) === hash;
  }
}

const ada = Admin.restore({
  id: 'adm_ada',
  email: 'ada@example.test',
  name: 'Ada',
  role: 'read-only',
  passwordHash: null,
  externalId: 'usr_ada',
  createdAt: start,
  updatedAt: start,
  lastSignedInAt: null,
});

function setup(roles: Record<string, AdminRole> = { [APP]: 'admin', [OTHER]: 'read-only' }) {
  let now = start;
  const clock = () => now;
  const scope = new FakeScope();
  const keys = new ScopedAdminKeys(scope);
  const principals = new Map<string, PrincipalApplications>([
    [
      'usr_ada',
      {
        adminId: ada.id,
        applications: Object.entries(roles).map(([id, role]) => ({
          id,
          slug: id,
          name: id,
          role,
          createdAt: start,
          owners: 1,
          group: null,
        })),
      },
    ],
  ]);
  const roster = { find: async (externalId: string) => principals.get(externalId) ?? null };
  const admins = { findById: async (id: string) => (id === ada.id ? ada : null) };
  const create = new CreateAdminKey(keys, new FakeSecrets(), clock);
  return {
    keys,
    scope,
    principals,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    make: new MakePrincipalAdminKey(roster, scope, create, scopesOf, admins),
    list: new ListPrincipalAdminKeys(roster, scope, keys, scopesOf, admins),
    revoke: new RevokePrincipalAdminKey(keys, scope, clock),
  };
}

const request = {
  applicationId: APP,
  externalId: 'usr_ada',
  name: 'Claude (connected through pilo.sh)',
  scopes: ['admin.catalog.read'],
  grantId: 'grt_1',
  expiresAt: null,
};

describe('admin keys the operator makes for a principal (ADR-030)', () => {
  it('makes a key created by the principal, in the application, once per grant', async () => {
    const { make, keys } = setup();

    const made = await make.execute(request);

    expect(made.secret).toMatch(/^pak_/);
    expect(made.applicationId).toBe(APP);
    expect(made.creator).toEqual({ id: 'adm_ada', email: 'ada@example.test', name: 'Ada' });
    expect(made.adminKey.toState()).toMatchObject({
      createdBy: 'adm_ada',
      scopes: ['admin.catalog.read'],
      origin: 'operator',
      grantId: 'grt_1',
    });
    expect(keys.rows.map((row) => row.applicationId)).toEqual([APP]);
    await expect(make.execute({ ...request, name: 'again' })).rejects.toBeInstanceOf(
      AdminKeyGrantTakenError,
    );
    expect(keys.rows).toHaveLength(1);
    // The same grant in another application is another authorization.
    await make.execute({ ...request, applicationId: OTHER });
    expect(keys.rows).toHaveLength(2);
  });

  it('bounds the scopes by the role the principal holds in that application', async () => {
    const { make, keys } = setup();

    await expect(
      make.execute({ ...request, applicationId: OTHER, scopes: ['admin.catalog.write'] }),
    ).rejects.toBeInstanceOf(AdminKeyScopeNotGrantableError);
    expect(keys.rows).toHaveLength(0);
    // Without scopes: read-only.
    const made = await make.execute({ ...request, scopes: undefined });
    expect(made.adminKey.toState().scopes).toEqual(['admin.catalog.read', 'admin.billing.read']);
    expect(made.grantableScopes).toEqual(SCOPES.admin);
  });

  it('refuses an unknown principal, an application they do not administer and a bad grant', async () => {
    const { make } = setup();

    await expect(make.execute({ ...request, externalId: 'usr_nobody' })).rejects.toBeInstanceOf(
      PrincipalNotFoundError,
    );
    await expect(
      make.execute({ ...request, applicationId: 'app_90000000000000000000000000' }),
    ).rejects.toBeInstanceOf(ApplicationNotFoundError);
    await expect(make.execute({ ...request, grantId: 'x'.repeat(201) })).rejects.toBeInstanceOf(
      AdminKeyInvalidError,
    );
  });

  it('lists the keys it made across the principal applications, never a console key', async () => {
    const { make, list, keys, scope } = setup();
    await make.execute(request);
    await make.execute({ ...request, applicationId: OTHER, grantId: 'grt_2' });
    // A key Ada created herself in the console.
    await scope.run(APP, () =>
      keys.insert(
        AdminKey.create({
          id: 'adk_console',
          name: 'CI',
          prefix: 'pak_console',
          hash: 'hash(console)',
          scopes: ['admin.catalog.read'],
          createdBy: 'adm_ada',
          now: start,
        }),
      ),
    );

    const listed = await list.execute('usr_ada');

    expect(
      listed.map(({ applicationId, adminKey }) => [applicationId, adminKey.toState().grantId]),
    ).toEqual([
      [APP, 'grt_1'],
      [OTHER, 'grt_2'],
    ]);
    expect(listed[1]?.grantableScopes).toEqual(SCOPES['read-only']);
    expect(await list.execute('usr_nobody')).toEqual([]);
  });

  it('does not list the keys of an application the principal left', async () => {
    const { make, list, principals } = setup();
    await make.execute(request);
    principals.get('usr_ada')!.applications = [];

    expect(await list.execute('usr_ada')).toEqual([]);
  });

  it('revokes a key it made, and no other', async () => {
    const { make, revoke, keys, scope, advance } = setup();
    const made = await make.execute(request);
    await scope.run(APP, () =>
      keys.insert(
        AdminKey.create({
          id: 'adk_console',
          name: 'CI',
          prefix: 'pak_console',
          hash: 'hash(console)',
          scopes: ['admin.catalog.read'],
          createdBy: 'adm_ada',
          now: start,
        }),
      ),
    );
    advance(1000);

    await expect(revoke.execute({ applicationId: APP, id: 'adk_console' })).rejects.toBeInstanceOf(
      AdminKeyNotFoundError,
    );
    await expect(
      revoke.execute({ applicationId: OTHER, id: made.adminKey.id }),
    ).rejects.toBeInstanceOf(AdminKeyNotFoundError);
    await revoke.execute({ applicationId: APP, id: made.adminKey.id });

    const [operatorKey, consoleKey] = keys.rows.map((row) => row.state);
    expect(operatorKey?.revokedAt).toEqual(new Date(start.getTime() + 1000));
    expect(consoleKey?.revokedAt).toBeNull();
  });
});
