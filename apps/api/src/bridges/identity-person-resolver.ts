import { type GetCurrentSession, SessionInvalidError } from '@pilo-platform/identity';
import type { Person, PersonResolver } from '@pilo-platform/organizations';

// Connects the organizations domain to the identity domain: the person behind a session token.
export class IdentityPersonResolver implements PersonResolver {
  constructor(private readonly currentSession: GetCurrentSession) {}

  async resolve(sessionToken: string): Promise<Person | null> {
    try {
      const { account } = await this.currentSession.execute({ sessionToken });
      return {
        accountId: account.id,
        email: account.email,
        firstName: account.firstName,
        hasAccess: account.toState().access === 'GRANTED',
      };
    } catch (error) {
      if (error instanceof SessionInvalidError) {
        return null;
      }
      throw error;
    }
  }
}
