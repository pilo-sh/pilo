import { ID_PATTERN } from '@pilo/ids';
import { describe, expect, it, vi } from 'vitest';
import type { AdminRole, ApplicationState, PrincipalProfile } from '../domain/admins.types.js';
import {
  AdminInvalidError,
  ApplicationDefaultError,
  ApplicationLastOwnerError,
  ApplicationNotFoundError,
  ApplicationSlugReservedError,
  ApplicationSlugTakenError,
  PrincipalNotFoundError,
  PrincipalSoleOwnerError,
} from '../domain/errors.js';
import type {
  AdminSignInTokenStore,
  LockedPrincipalRoster,
  PrincipalRoster,
  SecretTokens,
} from './admins.types.js';
import { CreateApplication } from './create-application.js';
import { DeleteApplication } from './delete-application.js';
import { DeletePrincipal } from './delete-principal.js';
import { ListPrincipalApplications } from './list-principal-applications.js';
import { OpenPrincipalSession } from './open-principal-session.js';
import { RemovePrincipal } from './remove-principal.js';
import { SetPrincipalRole } from './set-principal-role.js';
import { UpdatePrincipal } from './update-principal.js';

const now = new Date('2026-12-09T10:00:00.000Z');
const clock = () => now;
const DEFAULT = 'app_default';

interface Person extends PrincipalProfile {
  id: string;
}

// An in-memory roster: the lock is the test's single thread, and work that throws leaves nothing
// behind, as a transaction rolled back does.
class InMemoryPrincipalRoster implements PrincipalRoster {
  applications = new Map<string, ApplicationState>();
  people = new Map<string, Person>();
  // application id → admin id → role
  memberships = new Map<string, Map<string, AdminRole>>();
  // Rows other domains hold for an application, by table: what deleting it removes.
  data = new Map<string, Record<string, number>>();
  jobs = new Map<string, number>();
  // Console sessions and one-time sign-in tokens, counted by admin id.
  sessions = new Map<string, number>();
  signInTokens = new Map<string, number>();
  // Steps the store refuses, for a test.
  failing: Partial<LockedPrincipalRoster> = {};

  constructor() {
    this.applications.set(DEFAULT, {
      id: DEFAULT,
      slug: 'default',
      name: 'Default',
      createdAt: now,
    });
    this.memberships.set(DEFAULT, new Map());
  }

  async locked<T>(work: (roster: LockedPrincipalRoster) => Promise<T>): Promise<T> {
    const before = {
      applications: new Map(this.applications),
      people: new Map(this.people),
      memberships: new Map(
        [...this.memberships].map(([id, members]) => [id, new Map(members)] as const),
      ),
      data: new Map(this.data),
      jobs: new Map(this.jobs),
      sessions: new Map(this.sessions),
      signInTokens: new Map(this.signInTokens),
    };
    try {
      return await work(this.lockedRoster());
    } catch (error) {
      Object.assign(this, before);
      throw error;
    }
  }

  async find(externalId: string) {
    const person = [...this.people.values()].find((one) => one.externalId === externalId);
    if (!person) {
      return null;
    }
    return { adminId: person.id, applications: this.applicationsOf(person.id) };
  }

  private applicationsOf(adminId: string) {
    return [...this.memberships]
      .filter(([, members]) => members.has(adminId))
      .map(([id, members]) => {
        const { slug, name, createdAt } = this.applications.get(id)!;
        const owners = [...members.values()].filter((role) => role === 'owner').length;
        return { id, slug, name, createdAt, role: members.get(adminId)!, owners };
      })
      .toSorted((a, b) => a.name.localeCompare(b.name));
  }

  rolesIn(applicationId: string): Record<string, AdminRole> {
    return Object.fromEntries(
      [...(this.memberships.get(applicationId) ?? [])].map(([adminId, role]) => [
        this.people.get(adminId)!.externalId,
        role,
      ]),
    );
  }

  // The store's own steps, whatever `failing` replaces.
  lockedRosterForTests(): LockedPrincipalRoster {
    const failing = this.failing;
    this.failing = {};
    try {
      return this.lockedRoster();
    } finally {
      this.failing = failing;
    }
  }

  private lockedRoster(): LockedPrincipalRoster {
    const roster: LockedPrincipalRoster = {
      createApplication: async (application) => {
        if ([...this.applications.values()].some((one) => one.slug === application.slug)) {
          return false;
        }
        this.applications.set(application.id, application);
        this.memberships.set(application.id, new Map());
        return true;
      },
      hasApplication: async (id) => this.applications.has(id),
      findPrincipalId: async (externalId) =>
        [...this.people.values()].find((one) => one.externalId === externalId)?.id ?? null,
      findPrincipal: async (externalId) => {
        const known = [...this.people.values()].find((one) => one.externalId === externalId);
        return known ? { id: known.id, email: known.email, name: known.name } : null;
      },
      addPrincipal: async (id, profile) => {
        this.people.set(id, { id, ...profile });
      },
      describePrincipal: async (id, profile) => {
        this.people.set(id, { id, ...profile });
      },
      roleIn: async (applicationId, adminId) =>
        this.memberships.get(applicationId)?.get(adminId) ?? null,
      countOwners: async (applicationId) =>
        [...(this.memberships.get(applicationId)?.values() ?? [])].filter(
          (role) => role === 'owner',
        ).length,
      setRole: async (applicationId, adminId, role) => {
        this.memberships.get(applicationId)!.set(adminId, role);
      },
      remove: async (applicationId, adminId) => {
        this.memberships.get(applicationId)!.delete(adminId);
        if (![...this.memberships.values()].some((members) => members.has(adminId))) {
          this.people.delete(adminId);
        }
      },
      applicationsOf: async (adminId) => this.applicationsOf(adminId),
      deletePrincipal: async (adminId) => {
        const removal = {
          applications: this.applicationsOf(adminId).length,
          sessions: this.sessions.get(adminId) ?? 0,
          signInTokens: this.signInTokens.get(adminId) ?? 0,
        };
        for (const members of this.memberships.values()) {
          members.delete(adminId);
        }
        this.sessions.delete(adminId);
        this.signInTokens.delete(adminId);
        this.people.delete(adminId);
        return removal;
      },
      findApplication: async (id) => {
        const application = this.applications.get(id);
        return application ? { slug: application.slug, isDefault: id === DEFAULT } : null;
      },
      deleteApplication: async (id) => {
        const members = [...(this.memberships.get(id)?.keys() ?? [])];
        const removal = {
          rows: { ...this.data.get(id), admin_memberships: members.length },
          jobs: this.jobs.get(id) ?? 0,
          principals: 0,
        };
        this.data.delete(id);
        this.jobs.delete(id);
        this.memberships.delete(id);
        for (const adminId of members) {
          if (![...this.memberships.values()].some((others) => others.has(adminId))) {
            this.people.delete(adminId);
            removal.principals += 1;
          }
        }
        this.applications.delete(id);
        return removal;
      },
    };
    return { ...roster, ...this.failing };
  }
}

const ada = { externalId: 'user-ada', email: ' Ada@Example.TEST ', name: ' Ada ' };
const person = (externalId: string) => ({
  externalId,
  email: `${externalId}@example.test`,
  name: externalId,
});

function setup() {
  const roster = new InMemoryPrincipalRoster();
  return {
    roster,
    create: new CreateApplication(roster, clock),
    setRole: new SetPrincipalRole(roster, clock),
    remove: new RemovePrincipal(roster),
    deleteApplication: new DeleteApplication(roster),
    list: new ListPrincipalApplications(roster),
    update: new UpdatePrincipal(roster, clock),
    deletePrincipal: new DeletePrincipal(roster),
  };
}

describe('CreateApplication', () => {
  it('creates the application with the person as its owner', async () => {
    const { roster, create } = setup();
    const created = await create.execute({ slug: 'acme', name: ' Acme ', owner: ada });
    expect(created).toEqual({
      id: expect.stringMatching(ID_PATTERN),
      slug: 'acme',
      name: 'Acme',
      ownerId: expect.stringMatching(/^adm_/),
    });
    expect(created.id.startsWith('app_')).toBe(true);
    expect(roster.applications.get(created.id)).toEqual({
      id: created.id,
      slug: 'acme',
      name: 'Acme',
      createdAt: now,
    });
    expect(roster.people.get(created.ownerId)).toEqual({
      id: created.ownerId,
      externalId: 'user-ada',
      email: 'ada@example.test',
      name: 'Ada',
    });
    expect(roster.rolesIn(created.id)).toEqual({ 'user-ada': 'owner' });
  });

  it('gives a person they already know a second application, under the same id', async () => {
    const { roster, create } = setup();
    const first = await create.execute({ slug: 'first', name: 'First', owner: ada });
    const second = await create.execute({
      slug: 'second',
      name: 'Second',
      owner: { ...ada, name: 'Ada L.' },
    });
    expect(second.ownerId).toBe(first.ownerId);
    expect(roster.people.size).toBe(1);
    expect(roster.people.get(first.ownerId)?.name).toBe('Ada L.');
  });

  it('refuses a taken slug, and stores nothing of it', async () => {
    const { roster, create } = setup();
    await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    await expect(
      create.execute({ slug: 'acme', name: 'Other', owner: person('user-bob') }),
    ).rejects.toThrow(ApplicationSlugTakenError);
    expect(roster.applications.size).toBe(2);
    expect([...roster.people.values()].map((one) => one.externalId)).toEqual(['user-ada']);
  });

  it("refuses a malformed slug and the console's own words", async () => {
    const { create } = setup();
    for (const slug of ['Not A Slug', '-acme', 'acme-', 'a'.repeat(64), '']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(async () => create.execute({ slug, name: 'Acme', owner: ada })).rejects.toThrow(
        AdminInvalidError,
      );
    }
    for (const slug of ['settings', 'sign-in', 'products', 'v1', 'api-keys']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(async () => create.execute({ slug, name: 'Acme', owner: ada })).rejects.toThrow(
        ApplicationSlugReservedError,
      );
    }
  });

  it('refuses an invalid name or owner before storing anything', async () => {
    const { roster, create } = setup();
    const invalid = [
      { slug: 'acme', name: '  ', owner: ada },
      { slug: 'acme', name: 'a'.repeat(101), owner: ada },
      { slug: 'acme', name: 'Acme', owner: { ...ada, externalId: 'bad id!' } },
      { slug: 'acme', name: 'Acme', owner: { ...ada, externalId: '' } },
      { slug: 'acme', name: 'Acme', owner: { ...ada, email: 'not-an-email' } },
      { slug: 'acme', name: 'Acme', owner: { ...ada, name: ' ' } },
      { slug: 'acme', name: 'Acme', owner: { ...ada, name: 'a'.repeat(121) } },
    ];
    for (const input of invalid) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(async () => create.execute(input)).rejects.toThrow(AdminInvalidError);
    }
    expect(roster.applications.size).toBe(1);
    expect(roster.people.size).toBe(0);
  });

  it('leaves no application when its owner cannot be stored', async () => {
    const { roster, create } = setup();
    roster.failing = { setRole: async () => Promise.reject(new Error('database down')) };
    await expect(create.execute({ slug: 'acme', name: 'Acme', owner: ada })).rejects.toThrow(
      'database down',
    );
    expect([...roster.applications.keys()]).toEqual([DEFAULT]);
    expect(roster.people.size).toBe(0);
  });
});

describe('SetPrincipalRole', () => {
  it('makes a person an admin of an application, then changes their role, idempotently', async () => {
    const { roster, create, setRole } = setup();
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    const bob = { applicationId: id, ...person('user-bob') };
    const added = await setRole.execute({ ...bob, role: 'read-only' });
    expect(added).toEqual({ adminId: expect.stringMatching(/^adm_/), role: 'read-only' });
    await expect(setRole.execute({ ...bob, role: 'read-only' })).resolves.toEqual(added);
    await expect(setRole.execute({ ...bob, name: 'Bob', role: 'admin' })).resolves.toEqual({
      adminId: added.adminId,
      role: 'admin',
    });
    expect(roster.rolesIn(id)).toEqual({ 'user-ada': 'owner', 'user-bob': 'admin' });
    expect(roster.people.get(added.adminId)?.name).toBe('Bob');
  });

  it("keeps an application's last owner, and demotes one of two", async () => {
    const { roster, create, setRole } = setup();
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    const demoted = { applicationId: id, ...ada, name: 'Renamed', role: 'admin' as const };
    await expect(setRole.execute(demoted)).rejects.toThrow(ApplicationLastOwnerError);
    // Nothing of the refused change is kept, not even the refreshed name.
    expect([...roster.people.values()][0]?.name).toBe('Ada');
    // An owner staying owner is no demotion.
    await expect(setRole.execute({ ...demoted, role: 'owner' })).resolves.toBeDefined();
    await setRole.execute({ applicationId: id, ...person('user-bob'), role: 'owner' });
    await setRole.execute(demoted);
    expect(roster.rolesIn(id)).toEqual({ 'user-ada': 'admin', 'user-bob': 'owner' });
  });

  it('counts the owners of the application it changes only', async () => {
    const { create, setRole } = setup();
    const first = await create.execute({ slug: 'first', name: 'First', owner: ada });
    await create.execute({ slug: 'second', name: 'Second', owner: ada });
    await expect(
      setRole.execute({ applicationId: first.id, ...ada, role: 'read-only' }),
    ).rejects.toThrow(ApplicationLastOwnerError);
  });

  it('answers an unknown application as not found, and creates nobody for it', async () => {
    const { roster, setRole } = setup();
    await expect(
      setRole.execute({ applicationId: 'app_unknown', ...ada, role: 'owner' }),
    ).rejects.toThrow(ApplicationNotFoundError);
    expect(roster.people.size).toBe(0);
  });

  it('refuses an invalid id, email, name or role', async () => {
    const { setRole } = setup();
    const valid = { applicationId: DEFAULT, ...ada, role: 'admin' as const };
    for (const input of [
      { ...valid, externalId: 'bad id!' },
      { ...valid, externalId: 'a'.repeat(256) },
      { ...valid, email: 'nobody' },
      { ...valid, name: '' },
      { ...valid, role: 'superuser' as never },
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(async () => setRole.execute(input)).rejects.toThrow(AdminInvalidError);
    }
  });
});

describe('RemovePrincipal', () => {
  it('takes a person out of one application, and removes them once out of every one', async () => {
    const { roster, create, setRole, remove } = setup();
    const first = await create.execute({ slug: 'first', name: 'First', owner: ada });
    const second = await create.execute({ slug: 'second', name: 'Second', owner: ada });
    const bob = person('user-bob');
    const { adminId } = await setRole.execute({ applicationId: first.id, ...bob, role: 'admin' });
    await setRole.execute({ applicationId: second.id, ...bob, role: 'read-only' });
    await expect(remove.execute({ applicationId: first.id, externalId: 'user-bob' })).resolves.toBe(
      adminId,
    );
    expect(roster.people.has(adminId)).toBe(true);
    expect(roster.rolesIn(second.id)).toEqual({ 'user-ada': 'owner', 'user-bob': 'read-only' });
    await remove.execute({ applicationId: second.id, externalId: 'user-bob' });
    expect(roster.people.has(adminId)).toBe(false);
  });

  it("never removes an application's last owner", async () => {
    const { roster, create, setRole, remove } = setup();
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    const gone = { applicationId: id, externalId: 'user-ada' };
    await expect(remove.execute(gone)).rejects.toThrow(ApplicationLastOwnerError);
    await setRole.execute({ applicationId: id, ...person('user-bob'), role: 'owner' });
    await remove.execute(gone);
    expect(roster.rolesIn(id)).toEqual({ 'user-bob': 'owner' });
  });

  it('answers an unknown application, person or membership as not found', async () => {
    const { create, remove } = setup();
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    await expect(
      remove.execute({ applicationId: 'app_unknown', externalId: 'user-ada' }),
    ).rejects.toThrow(ApplicationNotFoundError);
    await expect(remove.execute({ applicationId: id, externalId: 'nobody' })).rejects.toThrow(
      PrincipalNotFoundError,
    );
    // Known, but no admin of that application.
    await expect(
      remove.execute({ applicationId: DEFAULT, externalId: 'user-ada' }),
    ).rejects.toThrow(PrincipalNotFoundError);
    await expect(async () =>
      remove.execute({ applicationId: id, externalId: 'bad id!' }),
    ).rejects.toThrow(AdminInvalidError);
  });
});

describe('DeleteApplication', () => {
  it('deletes the application with what it owns, and says how much, never what', async () => {
    const { roster, create, setRole, deleteApplication } = setup();
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    await setRole.execute({ applicationId: id, ...person('user-bob'), role: 'admin' });
    roster.data.set(id, { organizations: 3, api_keys: 1 });
    roster.jobs.set(id, 2);
    await expect(deleteApplication.execute(id)).resolves.toEqual({
      id,
      slug: 'acme',
      rows: { organizations: 3, api_keys: 1, admin_memberships: 2 },
      jobs: 2,
      principals: 2,
    });
    expect([...roster.applications.keys()]).toEqual([DEFAULT]);
    expect(roster.memberships.has(id)).toBe(false);
    expect(roster.data.size).toBe(0);
    expect(roster.jobs.size).toBe(0);
  });

  it('frees the slug for another application', async () => {
    const { create, deleteApplication } = setup();
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    await deleteApplication.execute(id);
    const again = await create.execute({ slug: 'acme', name: 'Acme again', owner: ada });
    expect(again.id).not.toBe(id);
  });

  it('removes the people left without any application, and keeps the others', async () => {
    const { roster, create, setRole, deleteApplication, list } = setup();
    const gone = await create.execute({ slug: 'gone', name: 'Gone', owner: ada });
    const kept = await create.execute({ slug: 'kept', name: 'Kept', owner: person('user-bob') });
    // Carol administers both, Ada the deleted one only.
    const carol = person('user-carol');
    const { adminId } = await setRole.execute({ applicationId: gone.id, ...carol, role: 'admin' });
    await setRole.execute({ applicationId: kept.id, ...carol, role: 'read-only' });
    const deleted = await deleteApplication.execute(gone.id);
    expect(deleted.principals).toBe(1);
    expect(roster.people.has(gone.ownerId)).toBe(false);
    expect(roster.people.has(adminId)).toBe(true);
    expect(roster.rolesIn(kept.id)).toEqual({ 'user-bob': 'owner', 'user-carol': 'read-only' });
    expect(await list.execute('user-carol')).toEqual([
      {
        id: kept.id,
        slug: 'kept',
        name: 'Kept',
        role: 'read-only',
        createdAt: now,
        soleOwner: false,
      },
    ]);
    expect(await list.execute('user-ada')).toEqual([]);
  });

  it('answers an unknown application as not found, twice the same', async () => {
    const { roster, create, deleteApplication } = setup();
    await expect(deleteApplication.execute('app_unknown')).rejects.toThrow(
      ApplicationNotFoundError,
    );
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    await deleteApplication.execute(id);
    await expect(deleteApplication.execute(id)).rejects.toThrow(ApplicationNotFoundError);
    expect([...roster.applications.keys()]).toEqual([DEFAULT]);
  });

  it("never deletes the instance's default application", async () => {
    const { roster, setRole, deleteApplication } = setup();
    await setRole.execute({ applicationId: DEFAULT, ...ada, role: 'owner' });
    const refused = vi.fn(async () => ({ rows: {}, jobs: 0, principals: 0 }));
    roster.failing = { deleteApplication: refused };
    await expect(deleteApplication.execute(DEFAULT)).rejects.toThrow(ApplicationDefaultError);
    expect(refused).not.toHaveBeenCalled();
    expect(roster.applications.has(DEFAULT)).toBe(true);
    expect(roster.rolesIn(DEFAULT)).toEqual({ 'user-ada': 'owner' });
  });

  it('leaves the application whole when something of it cannot be removed', async () => {
    const { roster, create, deleteApplication } = setup();
    const { id, ownerId } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    roster.data.set(id, { organizations: 1 });
    const whole = roster.lockedRosterForTests().deleteApplication;
    roster.failing = {
      // Removes everything, then fails: as a statement refused late in the transaction.
      deleteApplication: async (applicationId) => {
        await whole(applicationId);
        throw new Error('database down');
      },
    };
    await expect(deleteApplication.execute(id)).rejects.toThrow('database down');
    expect(roster.applications.has(id)).toBe(true);
    expect(roster.people.has(ownerId)).toBe(true);
    expect(roster.rolesIn(id)).toEqual({ 'user-ada': 'owner' });
    expect(roster.data.get(id)).toEqual({ organizations: 1 });
  });
});

describe('ListPrincipalApplications', () => {
  it("lists a person's applications with their role in each, and nobody else's", async () => {
    const { create, setRole, list } = setup();
    const beta = await create.execute({ slug: 'beta', name: 'Beta', owner: ada });
    const alpha = await create.execute({ slug: 'alpha', name: 'Alpha', owner: person('user-bob') });
    await setRole.execute({ applicationId: alpha.id, ...ada, role: 'read-only' });
    await create.execute({ slug: 'gamma', name: 'Gamma', owner: person('user-bob') });
    expect(await list.execute('user-ada')).toEqual([
      {
        id: alpha.id,
        slug: 'alpha',
        name: 'Alpha',
        role: 'read-only',
        createdAt: now,
        soleOwner: false,
      },
      { id: beta.id, slug: 'beta', name: 'Beta', role: 'owner', createdAt: now, soleOwner: true },
    ]);
    expect(await list.execute('nobody-known')).toEqual([]);
    await expect(list.execute('bad id!')).rejects.toThrow(AdminInvalidError);
  });

  it('says whose only owner a person is, as the roles change (#411)', async () => {
    const { create, setRole, list } = setup();
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    const soleOwner = async (externalId: string) =>
      (await list.execute(externalId)).map((application) => application.soleOwner);
    expect(await soleOwner('user-ada')).toEqual([true]);
    // Another admin changes nothing: they are no owner.
    await setRole.execute({ applicationId: id, ...person('user-bob'), role: 'admin' });
    expect(await soleOwner('user-ada')).toEqual([true]);
    expect(await soleOwner('user-bob')).toEqual([false]);
    // A second owner: neither is the only one.
    await setRole.execute({ applicationId: id, ...person('user-bob'), role: 'owner' });
    expect(await soleOwner('user-ada')).toEqual([false]);
    expect(await soleOwner('user-bob')).toEqual([false]);
    await setRole.execute({ applicationId: id, ...ada, role: 'read-only' });
    expect(await soleOwner('user-ada')).toEqual([false]);
    expect(await soleOwner('user-bob')).toEqual([true]);
  });
});

describe('UpdatePrincipal', () => {
  it('changes the email, the name or both, normalized, and leaves the rest', async () => {
    const { roster, create, update } = setup();
    const { ownerId } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    await expect(
      update.execute({ externalId: 'user-ada', email: ' New@Example.TEST ' }),
    ).resolves.toEqual({
      adminId: ownerId,
      externalId: 'user-ada',
      email: 'new@example.test',
      name: 'Ada',
    });
    await expect(update.execute({ externalId: 'user-ada', name: ' Ada L. ' })).resolves.toEqual({
      adminId: ownerId,
      externalId: 'user-ada',
      email: 'new@example.test',
      name: 'Ada L.',
    });
    await update.execute({ externalId: 'user-ada', email: 'both@example.test', name: 'Both' });
    expect(roster.people.get(ownerId)).toEqual({
      id: ownerId,
      externalId: 'user-ada',
      email: 'both@example.test',
      name: 'Both',
    });
    // Their roles are no part of it.
    expect(roster.rolesIn((await roster.find('user-ada'))!.applications[0]!.id)).toEqual({
      'user-ada': 'owner',
    });
  });

  it('takes the email of somebody else: a display copy identifies nobody', async () => {
    const { create, setRole, update } = setup();
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    await setRole.execute({ applicationId: id, ...person('user-bob'), role: 'admin' });
    await expect(
      update.execute({ externalId: 'user-bob', email: 'ada@example.test' }),
    ).resolves.toMatchObject({ email: 'ada@example.test', name: 'user-bob' });
  });

  it('refuses nothing to change, an invalid value or an unknown person, changing nothing', async () => {
    const { roster, create, update } = setup();
    const { ownerId } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    const before = { ...roster.people.get(ownerId) };
    for (const invalid of [
      {},
      { email: 'not-an-email' },
      { email: `${'a'.repeat(250)}@example.test` },
      { name: '   ' },
      { name: 'a'.repeat(121) },
      // One valid field does not carry an invalid one.
      { email: 'valid@example.test', name: '' },
    ]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(async () =>
        update.execute({ externalId: 'user-ada', ...invalid }),
      ).rejects.toThrow(AdminInvalidError);
    }
    await expect(async () =>
      update.execute({ externalId: 'bad id!', name: 'Ada' }),
    ).rejects.toThrow(AdminInvalidError);
    await expect(update.execute({ externalId: 'nobody', name: 'Nobody' })).rejects.toThrow(
      PrincipalNotFoundError,
    );
    expect(roster.people.get(ownerId)).toEqual(before);
    expect(roster.people.size).toBe(1);
  });
});

describe('DeletePrincipal', () => {
  it('removes a person from every application, with their sessions and tokens', async () => {
    const { roster, create, setRole, deletePrincipal } = setup();
    const first = await create.execute({ slug: 'first', name: 'First', owner: ada });
    const second = await create.execute({ slug: 'second', name: 'Second', owner: ada });
    const third = await create.execute({ slug: 'third', name: 'Third', owner: ada });
    const bob = person('user-bob');
    const { adminId } = await setRole.execute({ applicationId: first.id, ...bob, role: 'owner' });
    await setRole.execute({ applicationId: second.id, ...bob, role: 'admin' });
    await setRole.execute({ applicationId: third.id, ...bob, role: 'read-only' });
    roster.sessions.set(adminId, 2);
    roster.signInTokens.set(adminId, 1);
    await expect(deletePrincipal.execute('user-bob')).resolves.toEqual({
      adminId,
      applications: 3,
      sessions: 2,
      signInTokens: 1,
    });
    expect(roster.people.has(adminId)).toBe(false);
    expect(roster.sessions.has(adminId)).toBe(false);
    expect(roster.signInTokens.has(adminId)).toBe(false);
    for (const { id } of [first, second, third]) {
      expect(roster.rolesIn(id)).toEqual({ 'user-ada': 'owner' });
    }
    await expect(deletePrincipal.execute('user-bob')).rejects.toThrow(PrincipalNotFoundError);
  });

  it('names every application whose only owner they are, and removes nothing', async () => {
    const { roster, create, setRole, list, deletePrincipal } = setup();
    const zeta = await create.execute({ slug: 'zeta', name: 'Zeta', owner: ada });
    const alpha = await create.execute({ slug: 'alpha', name: 'Alpha', owner: ada });
    const shared = await create.execute({ slug: 'shared', name: 'Shared', owner: ada });
    const guest = await create.execute({ slug: 'guest', name: 'Guest', owner: person('user-bob') });
    await setRole.execute({ applicationId: shared.id, ...person('user-bob'), role: 'owner' });
    await setRole.execute({ applicationId: guest.id, ...ada, role: 'admin' });
    const refused = await deletePrincipal.execute('user-ada').catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(PrincipalSoleOwnerError);
    // The rule that keeps an application its last owner, for every application at once.
    expect(refused).toBeInstanceOf(ApplicationLastOwnerError);
    expect((refused as PrincipalSoleOwnerError).applications).toEqual([
      { id: alpha.id, slug: 'alpha', name: 'Alpha' },
      { id: zeta.id, slug: 'zeta', name: 'Zeta' },
    ]);
    // Exactly the applications the listing marks.
    expect(
      (await list.execute('user-ada')).filter(({ soleOwner }) => soleOwner).map(({ id }) => id),
    ).toEqual([alpha.id, zeta.id]);
    expect(await list.execute('user-ada')).toHaveLength(4);
    expect(roster.rolesIn(guest.id)).toEqual({ 'user-bob': 'owner', 'user-ada': 'admin' });
    // Once each has another owner, they go.
    await setRole.execute({ applicationId: zeta.id, ...person('user-bob'), role: 'owner' });
    await setRole.execute({ applicationId: alpha.id, ...person('user-eve'), role: 'owner' });
    await expect(deletePrincipal.execute('user-ada')).resolves.toMatchObject({ applications: 4 });
    expect(await list.execute('user-ada')).toEqual([]);
  });

  it('removes somebody who administers nothing any more', async () => {
    const { roster, deletePrincipal } = setup();
    await roster.locked((locked) => locked.addPrincipal('adm_alone', person('user-alone'), now));
    await expect(deletePrincipal.execute('user-alone')).resolves.toEqual({
      adminId: 'adm_alone',
      applications: 0,
      sessions: 0,
      signInTokens: 0,
    });
    expect(roster.people.size).toBe(0);
  });

  it('leaves the person whole when something of them cannot be removed', async () => {
    const { roster, create, setRole, deletePrincipal } = setup();
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    await setRole.execute({ applicationId: id, ...person('user-bob'), role: 'admin' });
    roster.failing = {
      deletePrincipal: async (adminId) => {
        await roster.lockedRosterForTests().deletePrincipal(adminId);
        throw new Error('storage refused');
      },
    };
    await expect(deletePrincipal.execute('user-bob')).rejects.toThrow('storage refused');
    expect(roster.rolesIn(id)).toEqual({ 'user-ada': 'owner', 'user-bob': 'admin' });
  });

  it('answers an unknown person as not found, and refuses a malformed id', async () => {
    const { deletePrincipal } = setup();
    await expect(deletePrincipal.execute('nobody')).rejects.toThrow(PrincipalNotFoundError);
    await expect(async () => deletePrincipal.execute('bad id!')).rejects.toThrow(AdminInvalidError);
  });
});

function opening() {
  const context = setup();
  const signInTokens = {
    issue: vi.fn(async () => undefined),
    consume: vi.fn(async () => null),
  } satisfies AdminSignInTokenStore;
  const tokens: SecretTokens = {
    generate: () => 'one-time-token',
    digest: (token) => `digest:${token}`,
    csrfOf: (token) => `csrf:${token}`,
  };
  return {
    ...context,
    signInTokens,
    open: new OpenPrincipalSession(context.roster, signInTokens, tokens, clock),
  };
}

describe('OpenPrincipalSession', () => {
  it('opens a one-time token valid a minute, stored as its digest only', async () => {
    const { create, open, signInTokens } = opening();
    const { ownerId } = await create.execute({ slug: 'acme', name: 'Acme', owner: ada });
    const expiresAt = new Date('2026-12-09T10:01:00.000Z');
    await expect(open.execute('user-ada')).resolves.toEqual({
      adminId: ownerId,
      token: 'one-time-token',
      expiresAt,
    });
    expect(signInTokens.issue).toHaveBeenCalledExactlyOnceWith({
      tokenHash: 'digest:one-time-token',
      adminId: ownerId,
      now,
      expiresAt,
    });
  });

  it('refuses somebody unknown, or who administers no application', async () => {
    const { roster, open, signInTokens } = opening();
    await expect(open.execute('nobody-here')).rejects.toThrow(PrincipalNotFoundError);
    roster.people.set('adm_idle', { id: 'adm_idle', ...person('user-idle') });
    await expect(open.execute('user-idle')).rejects.toThrow(PrincipalNotFoundError);
    await expect(open.execute('bad id!')).rejects.toThrow(AdminInvalidError);
    expect(signInTokens.issue).not.toHaveBeenCalled();
  });
});
