import { isRecentAuthentication } from '../domain/recent-authentication.js';
import type {
  AccountRepository,
  Authenticator,
  Clock,
  CurrentSessionState,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// « Who is this session token, with which access »: checked by the BFF on every request. `recent`
// tells the application whether a change that needs a recent sign-in will pass (#32).
export class GetCurrentSession {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { sessionToken: string }): Promise<CurrentSessionState> {
    const current = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    return { ...current, recent: isRecentAuthentication(current.session.assurance, this.clock()) };
  }
}
