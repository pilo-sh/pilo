import type { CreditReservation } from '../domain/credit-reservation.js';
import { ownedReservation } from './owned-reservation.js';
import { sourceOfKey } from './source-of-key.js';
import type {
  Clock,
  CreditsStore,
  ReservationInput,
  UsageSourceRepository,
} from './usage.types.js';

// The operation is over: the usage events attributed to the reservation are its real
// consumption (overspending already became debt), the rest is freed. Idempotent; nothing is
// written to the ledger.
export class SettleReservation {
  constructor(
    private readonly sources: UsageSourceRepository,
    private readonly store: CreditsStore,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ReservationInput): Promise<CreditReservation> {
    const source = await sourceOfKey(this.sources, input.apiKeyId);
    const now = this.clock();
    return this.store.forOrganization(input.organizationId, async (credits) => {
      const reservation = await ownedReservation(credits, input.reservationId, source.key);
      reservation.settle(now);
      await credits.saveReservation(reservation);
      return reservation;
    });
  }
}
