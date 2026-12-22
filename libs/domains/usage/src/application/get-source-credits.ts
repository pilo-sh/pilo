import type { GetOrganizationCredits } from './get-organization-credits.js';
import { sourceOfKey } from './source-of-key.js';
import type { CreditsView, SourceCreditsInput, UsageSourceRepository } from './usage.types.js';

// An organization's credits for a usage source, machine to machine: a background task of the
// application reads them without a signed-in person (#490). The API key must be linked to an
// active source, like for reporting usage or reserving credits.
export class GetSourceCredits {
  constructor(
    private readonly sources: UsageSourceRepository,
    private readonly credits: GetOrganizationCredits,
  ) {}

  async execute(input: SourceCreditsInput): Promise<CreditsView> {
    await sourceOfKey(this.sources, input.apiKeyId);
    return this.credits.execute({ organizationId: input.organizationId });
  }
}
