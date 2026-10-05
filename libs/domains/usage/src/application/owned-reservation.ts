import type { CreditReservation } from '../domain/credit-reservation.js';
import { ReservationNotFoundError } from '../domain/errors.js';
import type { OrganizationCredits } from './usage.types.js';

// A reservation of the organization, created by this source: other sources never see it.
export async function ownedReservation(
  credits: OrganizationCredits,
  reservationId: string,
  sourceKey: string,
): Promise<CreditReservation> {
  const reservation = await credits.findReservation(reservationId);
  if (reservation?.sourceKey !== sourceKey) {
    throw new ReservationNotFoundError();
  }
  return reservation;
}
