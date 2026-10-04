import type { RateLimiter } from '@pilo-platform/rate-limit';
import type { EarlyAccessRequest } from '../domain/early-access-request.js';
import { EarlyAccessRequestNotFoundError } from '../domain/errors.js';
import type { Clock, EarlyAccessRequestRepository } from './ports.js';
import { EARLY_ACCESS_RATE_LIMITS } from './rate-limits.js';

export interface DescribeEarlyAccessProjectInput {
  requestId: string;
  idea?: string;
  blocker?: string;
  clientIp: string;
}

export class DescribeEarlyAccessProject {
  constructor(
    private readonly requests: EarlyAccessRequestRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: DescribeEarlyAccessProjectInput): Promise<EarlyAccessRequest> {
    await this.rateLimiter.consume(EARLY_ACCESS_RATE_LIMITS.describePerIp, input.clientIp);

    const request = await this.requests.findById(input.requestId);
    if (!request) {
      throw new EarlyAccessRequestNotFoundError(input.requestId);
    }
    await this.rateLimiter.consume(EARLY_ACCESS_RATE_LIMITS.describePerEmail, request.email);

    request.describeProject({ idea: input.idea, blocker: input.blocker, now: this.clock() });
    await this.requests.update(request);
    return request;
  }
}
