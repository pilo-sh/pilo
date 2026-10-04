import { PROFILE_CODE_PATTERN } from './early-access.constants.js';
import type { EarlyAccessProfileState } from './early-access.types.js';
import { EarlyAccessRequestInvalidError } from './errors.js';

// An entry of the instance's profile whitelist, managed through the admin API. Removing it
// prevents future requests from using it; existing requests keep their profile.
export class EarlyAccessProfile {
  private constructor(private readonly state: EarlyAccessProfileState) {}

  static define(input: { code: string; now: Date }): EarlyAccessProfile {
    if (!PROFILE_CODE_PATTERN.test(input.code)) {
      throw new EarlyAccessRequestInvalidError(`Invalid profile code "${input.code}"`);
    }
    return new EarlyAccessProfile({ code: input.code, createdAt: input.now });
  }

  static restore(state: EarlyAccessProfileState): EarlyAccessProfile {
    return new EarlyAccessProfile({ ...state });
  }

  get code(): string {
    return this.state.code;
  }

  toState(): EarlyAccessProfileState {
    return { ...this.state };
  }
}
