import type { GetOrganizationCredits } from './get-organization-credits.js';
import type { OrganizationAccess } from './organization-access.js';
import type { CreditsView } from './usage.types.js';

// Every member sees the organization's credits (e.g. used / total in the workspace menu).
export class GetMyCredits {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly credits: GetOrganizationCredits,
  ) {}

  async execute(input: { sessionToken: string; organizationId: string }): Promise<CreditsView> {
    await this.access.assertMember(input.sessionToken, input.organizationId);
    return this.credits.execute({ organizationId: input.organizationId });
  }
}
