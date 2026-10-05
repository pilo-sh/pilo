import { and, eq, inArray } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { AccountRepository } from '../application/identity.types.js';
import { Account } from '../domain/account.js';
import { ACCESS_LEVELS, PASSWORD_SIGN_IN_METHOD } from '../domain/identity.constants.js';
import type { AccessLevel, SignInMethod } from '../domain/identity.types.js';
import { CREDENTIAL_PROVIDER_ID } from './identity.constants.js';
import { authAccounts, authUsers } from './identity.schema.js';
import type { AuthUserRow } from './identity.types.js';

function toAccess(value: string): AccessLevel {
  return (ACCESS_LEVELS as readonly string[]).includes(value) ? (value as AccessLevel) : 'WAITLIST';
}

export function toAccount(row: AuthUserRow): Account {
  return Account.restore({
    id: row.id,
    email: row.email,
    emailVerified: row.emailVerified,
    firstName: row.name,
    avatarUrl: row.image,
    locale: row.locale,
    access: toAccess(row.access),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export class PostgresAccountRepository implements AccountRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<Account | null> {
    const [row] = await this.db.select().from(authUsers).where(eq(authUsers.id, id));
    return row ? toAccount(row) : null;
  }

  async findByIds(ids: string[]): Promise<Account[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.db.select().from(authUsers).where(inArray(authUsers.id, ids));
    return rows.map(toAccount);
  }

  async findByEmail(email: string): Promise<Account | null> {
    const [row] = await this.db.select().from(authUsers).where(eq(authUsers.email, email));
    return row ? toAccount(row) : null;
  }

  async signInMethods(accountId: string): Promise<SignInMethod[]> {
    const rows = await this.db
      .select({ providerId: authAccounts.providerId })
      .from(authAccounts)
      .where(eq(authAccounts.userId, accountId));
    return [
      ...new Set(
        rows.map((row) =>
          row.providerId === CREDENTIAL_PROVIDER_ID ? PASSWORD_SIGN_IN_METHOD : row.providerId,
        ),
      ),
    ];
  }

  async save(account: Account): Promise<void> {
    const state = account.toState();
    await this.db
      .update(authUsers)
      .set({
        name: state.firstName,
        image: state.avatarUrl,
        locale: state.locale,
        access: state.access,
        updatedAt: state.updatedAt,
      })
      .where(eq(authUsers.id, state.id));
  }

  // Sessions and credentials go with it (foreign keys on delete cascade).
  async deleteUnverified(accountId: string): Promise<void> {
    await this.db
      .delete(authUsers)
      .where(and(eq(authUsers.id, accountId), eq(authUsers.emailVerified, false)));
  }
}
