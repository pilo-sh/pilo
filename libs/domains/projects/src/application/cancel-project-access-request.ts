import { AccessRequestNotFoundError } from '../domain/errors.js';
import type { ProjectAccess } from './project-access.js';
import type {
  Clock,
  ProjectAccessRequestInput,
  ProjectAccessRequestRepository,
} from './projects.types.js';

// The requester withdraws their own pending request.
export class CancelProjectAccessRequest {
  constructor(
    private readonly access: ProjectAccess,
    private readonly requests: ProjectAccessRequestRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ProjectAccessRequestInput): Promise<void> {
    const person = await this.access.authenticated(input.sessionToken);
    const request = await this.requests.findOwn(person.accountId, input.requestId);
    if (!request || request.projectId !== input.projectId) {
      throw new AccessRequestNotFoundError();
    }
    request.cancel(this.clock());
    await this.requests.save(request);
  }
}
