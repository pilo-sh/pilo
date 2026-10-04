import { EarlyAccessProfileNotFoundError } from '../domain/errors.js';
import type { EarlyAccessProfileRepository } from './early-access.types.js';

// Existing requests keep the removed profile: only future requests are affected.
export class RemoveEarlyAccessProfile {
  constructor(private readonly profiles: EarlyAccessProfileRepository) {}

  async execute(input: { code: string }): Promise<void> {
    if (!(await this.profiles.delete(input.code))) {
      throw new EarlyAccessProfileNotFoundError(input.code);
    }
  }
}
