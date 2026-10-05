import { generateId } from '@pilo-platform/ids';
import { CreditGrant } from '../domain/credit-grant.js';
import { CREDIT_GRANT_ID_PREFIX, MAX_CREDITS } from '../domain/usage.constants.js';
import { UsageInvalidError } from '../domain/errors.js';
import { toMicro } from '../domain/micro.js';
import { type CreditsEngine, ledgerEntry } from './credits-engine.js';
import type { OrganizationAccess } from './organization-access.js';
import type { Clock, CreditsStore, CreditsView } from './usage.types.js';

// Admin: credits offered by hand (commercial gesture, early access…), with or without expiry.
// They pay the debt first, like any grant.
export class GrantCredits {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly store: CreditsStore,
    private readonly engine: CreditsEngine,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    organizationId: string;
    credits: number;
    reason: string;
    expiresAt?: Date | null;
  }): Promise<CreditsView> {
    if (input.credits <= 0 || input.credits > MAX_CREDITS) {
      throw new UsageInvalidError(`credits must be between 0 and ${MAX_CREDITS}`);
    }
    await this.access.assertExists(input.organizationId);
    const now = this.clock();
    const prepared = await this.engine.prepare(input.organizationId);
    return this.store.forOrganization(input.organizationId, async (credits) => {
      const account = await this.engine.sync(
        credits,
        input.organizationId,
        prepared.allocations.credits,
        now,
      );
      const grant = CreditGrant.issue({
        id: generateId(CREDIT_GRANT_ID_PREFIX),
        organizationId: input.organizationId,
        origin: 'manual',
        allocationId: null,
        reason: input.reason,
        amountMicro: toMicro(input.credits, 'credits'),
        grantedAt: now,
        expiresAt: input.expiresAt ?? null,
      });
      account.receive(grant);
      await credits.insertGrant(grant);
      await credits.setDebt(account.debtMicro);
      await credits.appendLedger([
        ledgerEntry({
          organizationId: input.organizationId,
          kind: 'grant',
          amountMicro: grant.amountMicro,
          grantId: grant.id,
          createdAt: now,
        }),
      ]);
      return this.engine.view(credits, account, prepared, now);
    });
  }
}
