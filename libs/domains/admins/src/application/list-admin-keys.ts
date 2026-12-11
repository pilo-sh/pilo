import type {
  AdminKeyCreator,
  AdminKeyRepository,
  AdminRepository,
  ListedAdminKey,
} from './admins.types.js';

// The application's admin keys, newest first, revoked ones included, each with its creator and
// their role in the application now: the admins of the application as the console lists them,
// whose role comes from its group for a grouped application (ADR-022 § 9). A creator who lost
// every role there is still named, without a role: the key is unusable.
export class ListAdminKeys {
  constructor(
    private readonly adminKeys: AdminKeyRepository,
    private readonly admins: AdminRepository,
  ) {}

  async execute(): Promise<ListedAdminKey[]> {
    const [keys, admins] = await Promise.all([this.adminKeys.list(), this.admins.list()]);
    const current = new Map(admins.map((admin) => [admin.id, admin.toState()]));
    const former = new Map<string, AdminKeyCreator | null>();
    for (const createdBy of new Set(keys.map((key) => key.createdBy))) {
      if (createdBy !== null && !current.has(createdBy)) {
        // A handful at most: the people who created keys and left the application since.
        // oxlint-disable-next-line no-await-in-loop
        const admin = await this.admins.findById(createdBy);
        former.set(createdBy, admin ? creatorOf(admin.toState()) : null);
      }
    }
    return keys.map((adminKey) => {
      const { createdBy } = adminKey;
      const admin = createdBy === null ? undefined : current.get(createdBy);
      if (admin) {
        return { adminKey, creator: creatorOf(admin), creatorRole: admin.role };
      }
      return {
        adminKey,
        creator: createdBy === null ? null : (former.get(createdBy) ?? null),
        creatorRole: null,
      };
    });
  }
}

function creatorOf({ id, email, name }: AdminKeyCreator): AdminKeyCreator {
  return { id, email, name };
}
