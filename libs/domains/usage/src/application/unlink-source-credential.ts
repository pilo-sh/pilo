import { CredentialNotFoundError, SourceNotFoundError } from '../domain/errors.js';
import type { SourceView, UsageSourceRepository } from './usage.types.js';

// Withdraws an API key from a source: it can no longer report usage.
export class UnlinkSourceCredential {
  constructor(private readonly sources: UsageSourceRepository) {}

  async execute(input: { sourceKey: string; apiKeyId: string }): Promise<SourceView> {
    const source = await this.sources.findByKey(input.sourceKey);
    if (!source) {
      throw new SourceNotFoundError();
    }
    if (!(await this.sources.unlink(source.key, input.apiKeyId))) {
      throw new CredentialNotFoundError();
    }
    const credentials = await this.sources.credentials(source.key);
    return { source, credentials: credentials.map((credential) => credential.apiKeyId) };
  }
}
