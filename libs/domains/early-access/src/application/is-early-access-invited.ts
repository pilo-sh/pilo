import { normalizeEmail } from '../domain/early-access-request.js';
import { EarlyAccessRequestInvalidError } from '../domain/errors.js';
import type { EarlyAccessRequestRepository } from './early-access.types.js';

// Whether an admin invited this address: its account gets access at sign-up (#221).
export class IsEarlyAccessInvited {
  constructor(private readonly requests: EarlyAccessRequestRepository) {}

  async execute(input: { email: string }): Promise<boolean> {
    let email: string;
    try {
      email = normalizeEmail(input.email);
    } catch (error) {
      if (error instanceof EarlyAccessRequestInvalidError) {
        return false;
      }
      throw error;
    }
    return (await this.requests.findByEmail(email))?.invited ?? false;
  }
}
