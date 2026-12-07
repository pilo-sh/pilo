import { asc, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { OAuthProviderRepository } from '../application/identity.types.js';
import { OAUTH_PROVIDER_TYPES } from '../domain/identity.constants.js';
import type { OAuthProviderId, OAuthProviderType } from '../domain/identity.types.js';
import { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import { oauthProviders } from './identity.schema.js';
import type { OAuthProviderRow } from './identity.types.js';

// The application a row belongs to stays in persistence (#324): the domain never sees it.
function toDomain({
  applicationId: _applicationId,
  ...row
}: OAuthProviderRow): OAuthProviderSettings | null {
  return (OAUTH_PROVIDER_TYPES as readonly string[]).includes(row.type)
    ? OAuthProviderSettings.restore({ ...row, type: row.type as OAuthProviderType })
    : null;
}

export class PostgresOAuthProviderRepository implements OAuthProviderRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<OAuthProviderSettings[]> {
    const rows = await this.db.select().from(oauthProviders).orderBy(asc(oauthProviders.provider));
    return rows.flatMap((row) => toDomain(row) ?? []);
  }

  async find(provider: OAuthProviderId): Promise<OAuthProviderSettings | null> {
    const [row] = await this.db
      .select()
      .from(oauthProviders)
      .where(eq(oauthProviders.provider, provider));
    return row ? toDomain(row) : null;
  }

  async save(settings: OAuthProviderSettings): Promise<void> {
    const values = settings.toState();
    const { provider: _provider, ...changes } = values;
    await this.db
      .insert(oauthProviders)
      .values(values)
      .onConflictDoUpdate({
        target: [oauthProviders.applicationId, oauthProviders.provider],
        set: changes,
      });
  }

  async delete(provider: OAuthProviderId): Promise<boolean> {
    const deleted = await this.db
      .delete(oauthProviders)
      .where(eq(oauthProviders.provider, provider))
      .returning({ provider: oauthProviders.provider });
    return deleted.length > 0;
  }
}
