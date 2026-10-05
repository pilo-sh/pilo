import { generateId } from '@pilo-platform/ids';
import { CreditReservation } from '../domain/credit-reservation.js';
import { ReservationConflictError } from '../domain/errors.js';
import { toMicro } from '../domain/micro.js';
import { RESERVATION_ID_PREFIX } from '../domain/usage.constants.js';
import type { CreditsEngine } from './credits-engine.js';
import type { OrganizationAccess } from './organization-access.js';
import { sourceOfKey } from './source-of-key.js';
import type {
  Clock,
  CreditsStore,
  OrganizationCredits,
  PayloadHasher,
  ReservationResult,
  ReserveCreditsInput,
  UsageSourceRepository,
} from './usage.types.js';

// Authorizes an operation before it runs (docs/USAGE.md → Réservations): atomic under the
// organization's lock, so two calls never reserve the same credits; idempotent per (source,
// idempotency key). Platform does not estimate: the caller says how much to reserve.
export class ReserveCredits {
  constructor(
    private readonly deps: {
      access: OrganizationAccess;
      sources: UsageSourceRepository;
      store: CreditsStore;
      engine: CreditsEngine;
      hasher: PayloadHasher;
      clock?: Clock;
    },
  ) {}

  async execute(input: ReserveCreditsInput): Promise<ReservationResult> {
    const { access, sources, store, engine, hasher } = this.deps;
    const source = await sourceOfKey(sources, input.apiKeyId);
    await access.assertExists(input.organizationId);
    const amountMicro = toMicro(input.amount, 'amount');
    const payloadHash = hasher.hash({
      source: source.key,
      idempotencyKey: input.idempotencyKey,
      organizationId: input.organizationId,
      amountMicro,
      reference: input.reference ?? null,
      expiresAt: input.expiresAt?.toISOString() ?? null,
    });
    const now = this.deps.clock?.() ?? new Date();
    const { allocations, settings } = await engine.prepare(input.organizationId);
    return store.forOrganization(input.organizationId, async (credits) => {
      const replay = await this.replay(credits, source.key, input.idempotencyKey, payloadHash);
      if (replay) {
        await engine.sync(credits, input.organizationId, allocations.credits, now);
        return { reservation: replay, created: false };
      }
      const account = await engine.sync(credits, input.organizationId, allocations.credits, now);
      const reservation = CreditReservation.open({
        id: generateId(RESERVATION_ID_PREFIX),
        organizationId: input.organizationId,
        sourceKey: source.key,
        idempotencyKey: input.idempotencyKey,
        payloadHash,
        reference: input.reference ?? null,
        amountMicro,
        expiresAt: settings.reservationExpiry(input.expiresAt ?? null, now),
        capacityMicro: engine.capacityMicro(
          account,
          await engine.reservedMicro(credits, now),
          settings,
          now,
        ),
        now,
      });
      if (!(await credits.insertReservation(reservation))) {
        // The same key was used concurrently, or for another organization.
        const concurrent = await this.replay(
          credits,
          source.key,
          input.idempotencyKey,
          payloadHash,
        );
        if (!concurrent) {
          throw new ReservationConflictError();
        }
        return { reservation: concurrent, created: false };
      }
      return { reservation, created: true };
    });
  }

  private async replay(
    credits: OrganizationCredits,
    sourceKey: string,
    idempotencyKey: string,
    payloadHash: string,
  ): Promise<CreditReservation | null> {
    const existing = await credits.findReservationByKey(sourceKey, idempotencyKey);
    if (existing && existing.payloadHash !== payloadHash) {
      throw new ReservationConflictError();
    }
    return existing;
  }
}
