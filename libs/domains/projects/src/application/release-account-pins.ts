import type { ProjectPinRepository } from './projects.types.js';

// What the projects domain does when an account is deleted (#408): its pins go with it. They are
// personal, so nobody else could ever see or remove them. Idempotent: the deletion may be
// retried.
export class ReleaseAccountPins {
  constructor(private readonly pins: ProjectPinRepository) {}

  execute(accountId: string): Promise<void> {
    return this.pins.unpinAll(accountId);
  }
}
