import type {
  EarlyAccessRequestCriteria,
  EarlyAccessRequestPage,
  EarlyAccessRequestRepository,
} from './early-access.types.js';

// Admin: the early access requests, newest first, paged (#221).
export class ListEarlyAccessRequests {
  constructor(private readonly requests: EarlyAccessRequestRepository) {}

  async execute(criteria: EarlyAccessRequestCriteria): Promise<EarlyAccessRequestPage> {
    // One more than asked tells whether a next page exists.
    const rows = await this.requests.list({ ...criteria, limit: criteria.limit + 1 });
    const items = rows.slice(0, criteria.limit);
    return {
      items,
      nextCursor: rows.length > criteria.limit ? (items.at(-1)?.request.id ?? null) : null,
    };
  }
}
