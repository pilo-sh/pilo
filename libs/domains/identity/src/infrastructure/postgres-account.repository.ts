import { and, desc, eq, inArray, isNotNull, isNull, like, lt, ne } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type {
  AccountListCriteria,
  AccountRepository,
  UnlinkProviderResult,
} from '../application/identity.types.js';
import { Account } from '../domain/account.js';
import { ACCESS_LEVELS, PASSWORD_SIGN_IN_METHOD } from '../domain/identity.constants.js';
import type {
  AccessLevel,
  OAuthProviderId,
  SignInMethod,
  SignInMethods,
} from '../domain/identity.types.js';
import { ACCOUNT_TWO_FACTOR_ON, CREDENTIAL_PROVIDER_ID } from './identity.constants.js';
import { authAccounts, authUsers } from './identity.schema.js';
import type { AuthUserRow } from './identity.types.js';

function toAccess(value: string): AccessLevel {
  return (ACCESS_LEVELS as readonly string[]).includes(value) ? (value as AccessLevel) : 'WAITLIST';
}

// An account's row, and whether its two-factor authentication is on (#432).
function accountColumns() {
  return { user: authUsers, twoFactor: ACCOUNT_TWO_FACTOR_ON };
}

function toAccount({ user: row, twoFactor }: { user: AuthUserRow; twoFactor: boolean }): Account {
  return Account.restore({
    id: row.id,
    email: row.email,
    emailVerified: row.emailVerified,
    pendingEmail: row.pendingEmail,
    firstName: row.name,
    avatarUrl: row.image,
    locale: row.locale,
    access: toAccess(row.access),
    emailVerifiedAt: row.emailVerifiedAt,
    lastSignedInAt: row.lastSignedInAt,
    suspendedAt: row.suspendedAt,
    twoFactor,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export class PostgresAccountRepository implements AccountRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<Account | null> {
    const [row] = await this.db
      .select(accountColumns())
      .from(authUsers)
      .where(eq(authUsers.id, id));
    return row ? toAccount(row) : null;
  }

  async findByIds(ids: string[]): Promise<Account[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.db
      .select(accountColumns())
      .from(authUsers)
      .where(inArray(authUsers.id, ids));
    return rows.map(toAccount);
  }

  async findByEmail(email: string): Promise<Account | null> {
    const [row] = await this.db
      .select(accountColumns())
      .from(authUsers)
      .where(eq(authUsers.email, email));
    return row ? toAccount(row) : null;
  }

  async signInMethods(accountId: string): Promise<SignInMethod[]> {
    return (await this.signInMethodsOf([accountId])).get(accountId) ?? [];
  }

  async delete(accountId: string): Promise<void> {
    await this.db.delete(authUsers).where(eq(authUsers.id, accountId));
  }

  async signInMethodsOf(accountIds: string[]): Promise<Map<string, SignInMethod[]>> {
    const methods = new Map<string, SignInMethod[]>();
    if (accountIds.length === 0) {
      return methods;
    }
    const rows = await this.db
      .select({ userId: authAccounts.userId, providerId: authAccounts.providerId })
      .from(authAccounts)
      .where(inArray(authAccounts.userId, accountIds))
      .orderBy(authAccounts.createdAt);
    for (const row of rows) {
      const method =
        row.providerId === CREDENTIAL_PROVIDER_ID ? PASSWORD_SIGN_IN_METHOD : row.providerId;
      const known = methods.get(row.userId) ?? [];
      if (!known.includes(method)) {
        methods.set(row.userId, [...known, method]);
      }
    }
    return methods;
  }

  async describeSignInMethods(accountId: string): Promise<SignInMethods> {
    const rows = await this.db
      .select({
        providerId: authAccounts.providerId,
        providerEmail: authAccounts.providerEmail,
        createdAt: authAccounts.createdAt,
      })
      .from(authAccounts)
      .where(eq(authAccounts.userId, accountId))
      .orderBy(authAccounts.createdAt, authAccounts.id);
    return {
      password: rows.some((row) => row.providerId === CREDENTIAL_PROVIDER_ID),
      providers: rows
        .filter((row) => row.providerId !== CREDENTIAL_PROVIDER_ID)
        .map((row) => ({
          provider: row.providerId,
          email: row.providerEmail,
          linkedAt: row.createdAt,
        })),
    };
  }

  // The account's row is locked while its sign-in methods are counted and removed: two removals
  // at once run one after the other, and the second one sees what the first one left.
  async unlinkProvider(
    accountId: string,
    provider: OAuthProviderId,
  ): Promise<UnlinkProviderResult> {
    // The password is not a provider: it is never removed here.
    if (provider === CREDENTIAL_PROVIDER_ID) {
      return 'not-linked';
    }
    return this.db.transaction(async (tx) => {
      await tx
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(eq(authUsers.id, accountId))
        .for('update');
      const ofAccount = eq(authAccounts.userId, accountId);
      const [linked] = await tx
        .select({ id: authAccounts.id })
        .from(authAccounts)
        .where(and(ofAccount, eq(authAccounts.providerId, provider)))
        .limit(1);
      if (!linked) {
        return 'not-linked';
      }
      const [other] = await tx
        .select({ id: authAccounts.id })
        .from(authAccounts)
        .where(and(ofAccount, ne(authAccounts.providerId, provider)))
        .limit(1);
      if (!other) {
        return 'last-method';
      }
      await tx.delete(authAccounts).where(and(ofAccount, eq(authAccounts.providerId, provider)));
      return 'unlinked';
    });
  }

  async list(criteria: AccountListCriteria): Promise<Account[]> {
    const rows = await this.db
      .select(accountColumns())
      .from(authUsers)
      .where(
        and(
          criteria.emailPrefix === undefined
            ? undefined
            : like(authUsers.email, `${escapeLike(criteria.emailPrefix)}%`),
          criteria.access === undefined ? undefined : eq(authUsers.access, criteria.access),
          criteria.status === undefined
            ? undefined
            : criteria.status === 'SUSPENDED'
              ? isNotNull(authUsers.suspendedAt)
              : isNull(authUsers.suspendedAt),
          criteria.before === undefined ? undefined : lt(authUsers.id, criteria.before),
        ),
      )
      .orderBy(desc(authUsers.id))
      .limit(criteria.limit);
    return rows.map(toAccount);
  }

  async saveProfile(account: Account): Promise<void> {
    const state = account.toState();
    await this.db
      .update(authUsers)
      .set({
        name: state.firstName,
        image: state.avatarUrl,
        locale: state.locale,
        updatedAt: state.updatedAt,
      })
      .where(eq(authUsers.id, state.id));
  }

  async saveStanding(account: Account): Promise<void> {
    const state = account.toState();
    await this.db
      .update(authUsers)
      .set({ access: state.access, suspendedAt: state.suspendedAt, updatedAt: state.updatedAt })
      .where(eq(authUsers.id, state.id));
  }

  async savePendingEmail(account: Account): Promise<void> {
    const state = account.toState();
    await this.db
      .update(authUsers)
      .set({ pendingEmail: state.pendingEmail, updatedAt: state.updatedAt })
      .where(eq(authUsers.id, state.id));
  }

  // Sessions and credentials go with it (foreign keys on delete cascade).
  async deleteUnverified(accountId: string): Promise<void> {
    await this.db
      .delete(authUsers)
      .where(and(eq(authUsers.id, accountId), eq(authUsers.emailVerified, false)));
  }
}

// `%`, `_` and backslashes in a searched address match themselves.
function escapeLike(value: string): string {
  return value.replaceAll(/[\\%_]/g, (character) => `\\${character}`);
}
