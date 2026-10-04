import { EarlyAccessProfile } from '../domain/early-access-profile.js';
import { EarlyAccessProfileAlreadyExistsError } from '../domain/errors.js';
import type { Clock, EarlyAccessProfileRepository } from './early-access.types.js';

export class AddEarlyAccessProfile {
  constructor(
    private readonly profiles: EarlyAccessProfileRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { code: string }): Promise<EarlyAccessProfile> {
    const profile = EarlyAccessProfile.define({ code: input.code, now: this.clock() });
    if (!(await this.profiles.insert(profile))) {
      throw new EarlyAccessProfileAlreadyExistsError(profile.code);
    }
    return profile;
  }
}
