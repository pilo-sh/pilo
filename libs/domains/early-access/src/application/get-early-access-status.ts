import { normalizeEmail } from '../domain/early-access-request.js';
import type { EarlyAccessRequestStatus } from '../domain/early-access.types.js';
import { EarlyAccessRequestInvalidError } from '../domain/errors.js';
import type { EarlyAccessRequestRepository } from './early-access.types.js';

// Where this address stands in early access: invited, still pending, or null without a request
// (#507). Read again on every call: an invitation sent after the sign-up shows at the next one.
export class GetEarlyAccessStatus {
  constructor(private readonly requests: EarlyAccessRequestRepository) {}

  async execute(input: { email: string }): Promise<EarlyAccessRequestStatus | null> {
    let email: string;
    try {
      email = normalizeEmail(input.email);
    } catch (error) {
      if (error instanceof EarlyAccessRequestInvalidError) {
        return null;
      }
      throw error;
    }
    return (await this.requests.findByEmail(email))?.status ?? null;
  }
}
