import type { SourceView, UsageSourceRepository } from './usage.types.js';

export class ListSources {
  constructor(private readonly sources: UsageSourceRepository) {}

  async execute(): Promise<SourceView[]> {
    const [sources, credentials] = await Promise.all([
      this.sources.list(),
      this.sources.credentials(),
    ]);
    return sources.map((source) => ({
      source,
      credentials: credentials
        .filter((credential) => credential.sourceKey === source.key)
        .map((credential) => credential.apiKeyId),
    }));
  }
}
