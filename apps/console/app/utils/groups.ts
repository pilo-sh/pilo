import type { CatalogGroupSummary, CatalogOffer, DefaultOfferChoice } from '~/console.types';

export const groupOffers = (offers: readonly CatalogOffer[], key: string) =>
  offers.filter((offer) => offer.group === key);

// The prices a one-at-a-time group's default offer may be: a recurring price of an offer of the
// group (the active ones; the current default too, even withdrawn).
export function defaultOfferChoices(
  offers: readonly CatalogOffer[],
  group: CatalogGroupSummary,
): DefaultOfferChoice[] {
  return groupOffers(offers, group.key).flatMap((offer) =>
    offer.prices
      .filter(
        (price) =>
          price.type === 'recurring' && (price.active || price.id === group.defaultOffer?.priceId),
      )
      .map((price) => ({
        value: `${offer.key}:${price.id}`,
        offerKey: offer.key,
        priceId: price.id,
        offerName: offer.name,
        price,
      })),
  );
}

// The group's default offer, as listed: its offer and price.
export function defaultOfferOf(
  offers: readonly CatalogOffer[],
  group: CatalogGroupSummary,
): DefaultOfferChoice | undefined {
  const chosen = group.defaultOffer;
  const offer = chosen ? offers.find((one) => one.key === chosen.offerKey) : undefined;
  const price = offer?.prices.find((one) => one.id === chosen?.priceId);
  return offer && price
    ? {
        value: `${offer.key}:${price.id}`,
        offerKey: offer.key,
        priceId: price.id,
        offerName: offer.name,
        price,
      }
    : undefined;
}
