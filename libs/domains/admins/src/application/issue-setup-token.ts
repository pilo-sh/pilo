import type {
  AdminFirstRun,
  AdminSetupStore,
  Clock,
  IssuedSetupToken,
  SecretTokens,
} from './admins.types.js';

// At start, while the instance has no admin: a one-time token to create the owner, written to
// the API's logs (ADR-015 § 4). Whoever reaches the console first cannot claim the instance
// without it. Each API replica issues its own; any of them works, once. A token the operator set
// in the configuration (SETUP_TOKEN, #318) is accepted as well, for platforms whose logs are hard
// to read; all of them stop working once the owner exists. An instance run through the operator
// API has no first run: none is issued (ADR-022 § 5).
export class IssueSetupToken {
  constructor(
    private readonly setup: AdminSetupStore,
    private readonly tokens: SecretTokens,
    private readonly clock: Clock = () => new Date(),
    private readonly firstRun: AdminFirstRun = { closed: false },
  ) {}

  async execute(configured?: string): Promise<IssuedSetupToken | null> {
    if (this.firstRun.closed) {
      return null;
    }
    const now = this.clock();
    const token = this.tokens.generate();
    if (!(await this.setup.issueToken(this.tokens.digest(token), now))) {
      return null;
    }
    if (configured === undefined) {
      return { token, configuredAccepted: false };
    }
    return {
      token,
      configuredAccepted: await this.setup.issueToken(this.tokens.digest(configured), now),
    };
  }
}
