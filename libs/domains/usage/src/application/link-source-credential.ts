import {
  CredentialLinkedElsewhereError,
  CredentialNotFoundError,
  SourceNotFoundError,
} from '../domain/errors.js';
import type {
  Clock,
  CredentialDirectory,
  SourceView,
  UsageSourceRepository,
} from './usage.types.js';

// Allows an API key to report for a source. The source stays the stable identity: rotating a
// key means linking the new one, then revoking the old one. A key reports for one source.
export class LinkSourceCredential {
  constructor(
    private readonly sources: UsageSourceRepository,
    private readonly credentials: CredentialDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { sourceKey: string; apiKeyId: string }): Promise<SourceView> {
    const source = await this.sources.findByKey(input.sourceKey);
    if (!source) {
      throw new SourceNotFoundError();
    }
    if (!(await this.credentials.isActive(input.apiKeyId))) {
      throw new CredentialNotFoundError();
    }
    const linked = await this.sources.link({
      apiKeyId: input.apiKeyId,
      sourceKey: source.key,
      createdAt: this.clock(),
    });
    if (linked === 'taken') {
      const other = await this.sources.findByCredential(input.apiKeyId);
      throw new CredentialLinkedElsewhereError(other?.key ?? '');
    }
    const credentials = await this.sources.credentials(source.key);
    return { source, credentials: credentials.map((credential) => credential.apiKeyId) };
  }
}
