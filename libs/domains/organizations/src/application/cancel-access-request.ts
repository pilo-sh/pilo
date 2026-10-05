import { AccessRequestNotFoundError } from '../domain/errors.js';
import type { OrganizationAccess } from './organization-access.js';
import type { AccessRequestInput, AccessRequestRepository, Clock } from './organizations.types.js';

// The requester withdraws their own pending request.
export class CancelAccessRequest {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly requests: AccessRequestRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: AccessRequestInput): Promise<void> {
    const person = await this.access.authenticated(input.sessionToken);
    const request = await this.requests.findOwn(person.accountId, input.requestId);
    if (!request || request.organizationId !== input.organizationId) {
      throw new AccessRequestNotFoundError();
    }
    request.cancel(this.clock());
    await this.requests.save(request);
  }
}
