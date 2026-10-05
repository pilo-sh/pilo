import type { CreditReservation } from '../domain/credit-reservation.js';
import { ownedReservation } from './owned-reservation.js';
import { sourceOfKey } from './source-of-key.js';
import type {
  Clock,
  CreditsStore,
  ReservationInput,
  UsageSourceRepository,
} from './usage.types.js';

// A reservation as its source sees it, lazily expired.
export class GetReservation {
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
      if (reservation.expireIfDue(now)) {
        await credits.saveReservation(reservation);
      }
      return reservation;
    });
  }
}
