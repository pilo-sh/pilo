import type { RateLimiter } from '@pilo-platform/rate-limit';
import { EarlyAccessRequestNotFoundError } from '../domain/errors.js';
import { EARLY_ACCESS_RATE_LIMITS } from './early-access.constants.js';
import type {
  Clock,
  DescribeEarlyAccessProjectInput,
  EarlyAccessRequestRepository,
  EarlyAccessRequestView,
  EarlyAccessSettingsRepository,
} from './early-access.types.js';

export class DescribeEarlyAccessProject {
  constructor(
    private readonly requests: EarlyAccessRequestRepository,
    private readonly settings: EarlyAccessSettingsRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: DescribeEarlyAccessProjectInput): Promise<EarlyAccessRequestView> {
    await this.rateLimiter.consume(EARLY_ACCESS_RATE_LIMITS.describePerIp, input.clientIp);

    const request = await this.requests.findById(input.requestId);
    if (!request) {
      throw new EarlyAccessRequestNotFoundError(input.requestId);
    }
    await this.rateLimiter.consume(EARLY_ACCESS_RATE_LIMITS.describePerEmail, request.email);

    request.describeProject({ idea: input.idea, blocker: input.blocker, now: this.clock() });
    await this.requests.update(request);
    const settings = await this.settings.get();
    return { request, referralUrl: settings.referralUrlFor(request.toState().referralCode) };
  }
}
