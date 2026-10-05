import { SourceKeyTakenError } from '../domain/errors.js';
import { UsageSource } from '../domain/usage-source.js';
import type { Clock, UsageSourceRepository } from './usage.types.js';

export class RegisterSource {
  constructor(
    private readonly sources: UsageSourceRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { key: string; displayName: string }): Promise<UsageSource> {
    const source = UsageSource.register({ ...input, now: this.clock() });
    if ((await this.sources.insert(source)) === 'key_taken') {
      throw new SourceKeyTakenError();
    }
    return source;
  }
}
