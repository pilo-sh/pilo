import { SourceNotFoundError } from '../domain/errors.js';
import type { Clock, SourceView, UsageSourceRepository } from './usage.types.js';

export class UpdateSource {
  constructor(
    private readonly sources: UsageSourceRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    sourceKey: string;
    displayName?: string;
    active?: boolean;
  }): Promise<SourceView> {
    const source = await this.sources.findByKey(input.sourceKey);
    if (!source) {
      throw new SourceNotFoundError();
    }
    source.change(input, this.clock());
    await this.sources.save(source);
    const credentials = await this.sources.credentials(source.key);
    return { source, credentials: credentials.map((credential) => credential.apiKeyId) };
  }
}
