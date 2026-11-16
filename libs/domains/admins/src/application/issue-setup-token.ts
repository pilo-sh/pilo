import type { AdminSetupStore, Clock, SecretTokens } from './admins.types.js';

// At start, while the instance has no admin: a one-time token to create the owner, written to
// the API's logs (ADR-015 § 4). Whoever reaches the console first cannot claim the instance
// without it. Each API replica issues its own; any of them works, once.
export class IssueSetupToken {
  constructor(
    private readonly setup: AdminSetupStore,
    private readonly tokens: SecretTokens,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(): Promise<string | null> {
    const token = this.tokens.generate();
    return (await this.setup.issueToken(this.tokens.digest(token), this.clock())) ? token : null;
  }
}
