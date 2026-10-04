import { generateId } from '@pilo-platform/ids';
import type { RateLimiter } from '@pilo-platform/rate-limit';
import { EarlyAccessRequest, normalizeEmail } from '../domain/early-access-request.js';
import { EARLY_ACCESS_REQUEST_ID_PREFIX } from '../domain/early-access.constants.js';
import { EARLY_ACCESS_RATE_LIMITS, MAX_REFERRAL_CODE_ATTEMPTS } from './early-access.constants.js';
import type {
  Clock,
  EarlyAccessRequestRepository,
  ReferralCodeGenerator,
  RequestEarlyAccessInput,
  RequestEarlyAccessResult,
} from './early-access.types.js';

export class RequestEarlyAccess {
  constructor(
    private readonly requests: EarlyAccessRequestRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly referralCodes: ReferralCodeGenerator,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: RequestEarlyAccessInput): Promise<RequestEarlyAccessResult> {
    const email = normalizeEmail(input.email);
    await this.rateLimiter.consume(EARLY_ACCESS_RATE_LIMITS.requestPerIp, input.clientIp);
    await this.rateLimiter.consume(EARLY_ACCESS_RATE_LIMITS.requestPerEmail, email);

    const existing = await this.requests.findByEmail(email);
    if (existing) {
      return { request: await this.resubmit(existing, input), created: false };
    }

    // Attempts are sequential by nature: each one depends on the previous insert's outcome.
    // oxlint-disable no-await-in-loop
    for (let attempt = 0; attempt < MAX_REFERRAL_CODE_ATTEMPTS; attempt += 1) {
      const request = EarlyAccessRequest.submit({
        id: generateId(EARLY_ACCESS_REQUEST_ID_PREFIX),
        email,
        profile: input.profile,
        locale: input.locale,
        referralCode: this.referralCodes.generate(),
        referredByCode: input.referredByCode,
        now: this.clock(),
      });
      const result = await this.requests.insert(request);
      if (result === 'inserted') {
        return { request, created: true };
      }
      if (result === 'email_taken') {
        // Concurrent request for the same address: it keeps the first one's referral code.
        const winner = await this.requests.findByEmail(email);
        if (winner) {
          return { request: await this.resubmit(winner, input), created: false };
        }
      }
    }
    // oxlint-enable no-await-in-loop
    throw new Error('Could not allocate a unique referral code');
  }

  private async resubmit(
    request: EarlyAccessRequest,
    input: RequestEarlyAccessInput,
  ): Promise<EarlyAccessRequest> {
    request.resubmit({ profile: input.profile, locale: input.locale, now: this.clock() });
    await this.requests.update(request);
    return request;
  }
}
