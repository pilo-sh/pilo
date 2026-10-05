import { generateId } from '@pilo-platform/ids';
import { UnknownReservationError, UsageEventConflictError } from '../domain/errors.js';
import { UsageEvent } from '../domain/usage-event.js';
import { USAGE_EVENT_ID_PREFIX } from '../domain/usage.constants.js';
import { type CreditsEngine, ledgerEntry } from './credits-engine.js';
import { sourceOfKey } from './source-of-key.js';
import type { OrganizationAccess } from './organization-access.js';
import type {
  Clock,
  CreditsStore,
  MeterRepository,
  OrganizationCredits,
  PayloadHasher,
  PricingVersionRepository,
  RecordUsageInput,
  RecordUsageResult,
  UsageSourceRepository,
} from './usage.types.js';

// A usage source reports consumption for an organization: rated with the pricing version in
// force and always recorded (the consumption already happened); credits are taken from the
// grants expiring first, the rest becomes debt. Idempotent on (source, id).
export class RecordUsageEvent {
  constructor(
    private readonly deps: {
      access: OrganizationAccess;
      sources: UsageSourceRepository;
      meters: MeterRepository;
      pricing: PricingVersionRepository;
      store: CreditsStore;
      engine: CreditsEngine;
      hasher: PayloadHasher;
      clock?: Clock;
    },
  ) {}

  async execute(input: RecordUsageInput): Promise<RecordUsageResult> {
    const { access, sources, meters, pricing, store, engine, hasher } = this.deps;
    const source = await sourceOfKey(sources, input.apiKeyId, input.source);
    await access.assertExists(input.organizationId);
    // The fields that make the event and its cost: metadata is informative and stays out, so
    // a retry with another trace id is still the same event (the first metadata is kept).
    const payloadHash = hasher.hash({
      source: source.key,
      id: input.id,
      organizationId: input.organizationId,
      projectId: input.projectId ?? null,
      occurredAt: input.occurredAt.toISOString(),
      items: input.items,
      reservationId: input.reservationId ?? null,
    });
    const now = this.deps.clock?.() ?? new Date();
    const [activeMeters, version, allocations] = await Promise.all([
      meters
        .list()
        .then((list) => new Set(list.filter((meter) => meter.active).map((meter) => meter.key))),
      pricing.current(),
      engine.fetchAllocations(input.organizationId),
    ]);
    return store.forOrganization(input.organizationId, async (credits) => {
      const replay = await this.replay(credits, source.key, input.id, payloadHash);
      if (replay) {
        const account = await engine.sync(credits, input.organizationId, allocations.credits, now);
        return { event: replay, created: false, availableMicro: account.available(now) };
      }
      // Events remain the truth of consumption; a closed reservation accepts no new event (a
      // retry of a recorded one was answered above).
      const reservation = input.reservationId
        ? await credits.findReservation(input.reservationId)
        : null;
      if (input.reservationId && reservation?.sourceKey !== source.key) {
        throw new UnknownReservationError(input.reservationId);
      }
      reservation?.assertOpen(now);
      const event = UsageEvent.record({
        id: generateId(USAGE_EVENT_ID_PREFIX),
        organizationId: input.organizationId,
        source: source.key,
        externalId: input.id,
        projectId: input.projectId ?? null,
        occurredAt: input.occurredAt,
        items: input.items,
        metadata: input.metadata ?? {},
        payloadHash,
        reservationId: input.reservationId ?? null,
        pricing: version,
        activeMeters,
        now,
      });
      if (!(await credits.insertEvent(event))) {
        // The same (source, id) was recorded concurrently, or for another organization.
        const concurrent = await this.replay(credits, source.key, input.id, payloadHash);
        if (!concurrent) {
          throw new UsageEventConflictError();
        }
        const account = await engine.sync(credits, input.organizationId, allocations.credits, now);
        return { event: concurrent, created: false, availableMicro: account.available(now) };
      }
      const account = await engine.sync(credits, input.organizationId, allocations.credits, now);
      if (reservation) {
        reservation.attribute(event.costMicro, now);
        await credits.saveReservation(reservation);
      }
      if (event.costMicro > 0) {
        const { taken } = account.consume(event.costMicro, now);
        await Promise.all(taken.map(({ grant }) => credits.saveGrant(grant)));
        await credits.setDebt(account.debtMicro);
        await credits.appendLedger([
          ledgerEntry({
            organizationId: input.organizationId,
            kind: 'consumption',
            amountMicro: -event.costMicro,
            usageEventId: event.id,
            createdAt: now,
          }),
        ]);
      }
      await credits.addToAggregates(event);
      return { event, created: true, availableMicro: account.available(now) };
    });
  }

  // The event already recorded for this (source, id): same content → the recorded result;
  // different content → conflict.
  private async replay(
    credits: OrganizationCredits,
    sourceKey: string,
    externalId: string,
    payloadHash: string,
  ): Promise<UsageEvent | null> {
    const existing = await credits.findEvent(sourceKey, externalId);
    if (existing && existing.payloadHash !== payloadHash) {
      throw new UsageEventConflictError();
    }
    return existing;
  }
}
