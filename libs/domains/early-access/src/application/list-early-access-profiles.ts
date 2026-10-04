import type { EarlyAccessProfile } from '../domain/early-access-profile.js';
import type { EarlyAccessProfileRepository } from './early-access.types.js';

export class ListEarlyAccessProfiles {
  constructor(private readonly profiles: EarlyAccessProfileRepository) {}

  execute(): Promise<EarlyAccessProfile[]> {
    return this.profiles.list();
  }
}
