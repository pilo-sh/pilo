import { SourceNotFoundError } from '../domain/errors.js';
import type { UsageSource } from '../domain/usage-source.js';
import type { Clock, UsageSourceRepository } from './usage.types.js';

export class UpdateSource {
  constructor(
    private readonly sources: UsageSourceRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    sourceKey: string;
    displayName?: string;
    active?: boolean;
  }): Promise<UsageSource> {
    const source = await this.sources.findByKey(input.sourceKey);
    if (!source) {
      throw new SourceNotFoundError();
    }
    source.change(input, this.clock());
    await this.sources.save(source);
    return source;
  }
}
