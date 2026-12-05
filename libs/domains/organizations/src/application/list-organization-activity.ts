import { OrganizationNotFoundError } from '../domain/errors.js';
import type { ListOrganizations } from './list-organizations.js';
import type {
  ActivityPage,
  ActivityQuery,
  OrganizationActivityRepository,
} from './organizations.types.js';

// Admin: what happened to an organization, newest first, paged (ADR-021).
export class ListOrganizationActivity {
  constructor(
    private readonly organizations: ListOrganizations,
    private readonly activity: OrganizationActivityRepository,
  ) {}

  async execute(query: ActivityQuery): Promise<ActivityPage> {
    const [item] = (await this.organizations.execute({ query: query.organizationId, limit: 1 }))
      .items;
    if (!item || item.organization.id !== query.organizationId) {
      throw new OrganizationNotFoundError();
    }
    // One more than asked tells whether a next page exists.
    const rows = await this.activity.list({ ...query, limit: query.limit + 1 });
    const items = rows.slice(0, query.limit);
    return {
      items,
      nextCursor: rows.length > query.limit ? (items.at(-1)?.id ?? null) : null,
    };
  }
}
