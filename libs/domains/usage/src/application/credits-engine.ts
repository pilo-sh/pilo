import { generateId } from '@pilo/ids';
import { CreditAccount } from '../domain/credit-account.js';
import { CreditGrant } from '../domain/credit-grant.js';
import { addMicro } from '../domain/micro.js';
import type { UsageSettings } from '../domain/usage-settings.js';
import {
  CREDIT_GRANT_ID_PREFIX,
  LEDGER_ENTRY_ID_PREFIX,
  MICRO,
} from '../domain/usage.constants.js';
import type { CreditAllocation, LedgerEntryState } from '../domain/usage.types.js';
import type {
  AllocationSource,
  CreditsView,
  MeterInclusion,
  OrganizationCredits,
  UsageSettingsRepository,
} from './usage.types.js';

export function ledgerEntry(input: {
  organizationId: string;
  kind: LedgerEntryState['kind'];
  amountMicro: number;
  grantId?: string;
  usageEventId?: string;
  createdAt: Date;
}): LedgerEntryState {
  return {
    id: generateId(LEDGER_ENTRY_ID_PREFIX),
    organizationId: input.organizationId,
    kind: input.kind,
    amountMicro: input.amountMicro,
    grantId: input.grantId ?? null,
    usageEventId: input.usageEventId ?? null,
    createdAt: input.createdAt,
  };
}

// The shared rules of an organization's credits: import of the catalog's credit allocations
// (idempotent), debt repaid by new grants, lazy expiry, and the credits view.
export class CreditsEngine {
  constructor(
    private readonly allocations: AllocationSource,
    private readonly settings: UsageSettingsRepository,
  ) {}

  // Read before taking the organization's lock: work under the lock never needs a second
  // pooled connection.
  fetchAllocations(organizationId: string) {
    return this.allocations.allocations(organizationId);
  }

  async prepare(organizationId: string) {
    const [allocations, settings] = await Promise.all([
      this.fetchAllocations(organizationId),
      this.settings.get(),
    ]);
    return { allocations, settings };
  }

  // Brings the account up to date and returns it with the grants it holds.
  async sync(
    credits: OrganizationCredits,
    organizationId: string,
    allocations: CreditAllocation[],
    now: Date,
  ): Promise<CreditAccount> {
    const grants = await credits.grants();
    const account = new CreditAccount(grants, await credits.debtMicro());
    const imported = await credits.importedAllocationIds();
    const ledger: LedgerEntryState[] = [];
    const toInsert: CreditGrant[] = [];
    // Sequential: each grant repays the debt left by the previous one.
    // oxlint-disable no-await-in-loop
    for (const allocation of allocations
      .filter((candidate) => !imported.has(candidate.id))
      .toSorted((a, b) => a.periodStart.getTime() - b.periodStart.getTime())) {
      const grant = CreditGrant.issue({
        id: generateId(CREDIT_GRANT_ID_PREFIX),
        organizationId,
        origin: 'catalog',
        allocationId: allocation.id,
        reason: null,
        amountMicro: allocation.amount * MICRO,
        grantedAt: allocation.periodStart,
        expiresAt: allocation.expiresAt,
      });
      account.receive(grant);
      toInsert.push(grant);
      ledger.push(
        ledgerEntry({
          organizationId,
          kind: 'grant',
          amountMicro: grant.amountMicro,
          grantId: grant.id,
          createdAt: now,
        }),
      );
    }
    const expired = account.expire(now);
    for (const { grant, amount } of expired) {
      ledger.push(
        ledgerEntry({
          organizationId,
          kind: 'expiry',
          amountMicro: -amount,
          grantId: grant.id,
          createdAt: now,
        }),
      );
    }
    for (const grant of toInsert) {
      await credits.insertGrant(grant);
    }
    for (const { grant } of expired.filter((part) => !toInsert.includes(part.grant))) {
      await credits.saveGrant(grant);
    }
    await credits.setDebt(account.debtMicro);
    await credits.appendLedger(ledger);
    // Reservations expire lazily too; expiry writes nothing to the ledger.
    for (const reservation of await credits.pendingReservations()) {
      if (reservation.expireIfDue(now)) {
        await credits.saveReservation(reservation);
      }
    }
    return account;
  }

  // What pending reservations still hold.
  async reservedMicro(credits: OrganizationCredits, now: Date): Promise<number> {
    return (await credits.pendingReservations()).reduce(
      (sum, reservation) => addMicro(sum, reservation.heldMicro(now), 'The reserved credits'),
      0,
    );
  }

  // What a new reservation may engage: available credits (minus debt) not held by pending
  // reservations, plus the debt limit under ALLOW_DEBT. Grants are never touched.
  capacityMicro(
    account: CreditAccount,
    reservedMicro: number,
    settings: UsageSettings,
    now: Date,
  ): number {
    return account.available(now) - reservedMicro + settings.overdraftMicro;
  }

  async view(
    credits: OrganizationCredits,
    account: CreditAccount,
    prepared: {
      allocations: { credits: CreditAllocation[]; meters: MeterInclusion[] };
      settings: UsageSettings;
    },
    now: Date,
  ): Promise<CreditsView> {
    const { allocations } = prepared;
    const current = allocations.credits.filter(
      (allocation) =>
        allocation.periodEnd !== null &&
        allocation.periodStart <= now &&
        allocation.periodEnd > now,
    );
    const period =
      current.length > 0
        ? {
            start: new Date(
              Math.max(...current.map((allocation) => allocation.periodStart.getTime())),
            ),
            end: new Date(
              Math.min(...current.map((allocation) => allocation.periodEnd!.getTime())),
            ),
          }
        : null;
    const meters = allocations.meters.filter(
      (inclusion) => inclusion.periodStart <= now && inclusion.periodEnd > now,
    );
    const usedSincePeriod = period ? (await credits.usageSince(period.start)).costMicro : 0;
    const included = await Promise.all(
      [...new Set(meters.map((inclusion) => inclusion.meter))].map(async (meter) => {
        const ofMeter = meters.filter((inclusion) => inclusion.meter === meter);
        const start = new Date(
          Math.max(...ofMeter.map((inclusion) => inclusion.periodStart.getTime())),
        );
        const end = new Date(
          Math.min(...ofMeter.map((inclusion) => inclusion.periodEnd.getTime())),
        );
        const usage = await credits.usageSince(start);
        return {
          meter,
          amount: ofMeter.reduce((sum, inclusion) => sum + inclusion.amount, 0),
          usedMicro: usage.quantityMicroByMeter.get(meter) ?? 0,
          periodStart: start,
          periodEnd: end,
        };
      }),
    );
    return {
      unitName: prepared.settings.unitName,
      reservedMicro: await this.reservedMicro(credits, now),
      availableMicro: account.available(now),
      nextExpiry: account.nextExpiry(now),
      debtMicro: account.debtMicro,
      period,
      allowanceMicro: current.reduce((sum, allocation) => sum + allocation.amount * MICRO, 0),
      usedMicro: usedSincePeriod,
      included,
    };
  }
}
