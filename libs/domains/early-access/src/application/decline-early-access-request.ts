import { EarlyAccessRequestNotFoundError } from '../domain/errors.js';
import type { EarlyAccessRequest } from '../domain/early-access-request.js';
import type { Clock, EarlyAccessRequestRepository } from './early-access.types.js';

// Admin: turn a request down (#522). Nothing is sent to the address.
export class DeclineEarlyAccessRequest {
  constructor(
    private readonly requests: EarlyAccessRequestRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { requestId: string }): Promise<EarlyAccessRequest> {
    const request = await this.requests.findById(input.requestId);
    if (!request) {
      throw new EarlyAccessRequestNotFoundError(input.requestId);
    }
    request.decline(this.clock());
    await this.requests.update(request);
    return request;
  }
}

// Admin: erase a request and the personal data it holds (#522), e.g. at the person's demand. An
// access already granted to an account stays: it is the account's, revoked from the account.
export class DeleteEarlyAccessRequest {
  constructor(private readonly requests: EarlyAccessRequestRepository) {}

  async execute(input: { requestId: string }): Promise<void> {
    if (!(await this.requests.delete(input.requestId))) {
      throw new EarlyAccessRequestNotFoundError(input.requestId);
    }
  }
}
