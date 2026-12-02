import {
  COUNTRY_PATTERN,
  CURRENCY_PATTERN,
  MARKET_KEY_PATTERN,
  MAX_COUNTRIES_PER_MARKET,
  PRODUCT_NAME_MAX_LENGTH,
} from './catalog.constants.js';
import type { MarketState } from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';

function assertContent(input: { name: string; countries: string[]; currency: string }) {
  const name = input.name.trim();
  if (name.length === 0 || name.length > PRODUCT_NAME_MAX_LENGTH) {
    throw new CatalogInvalidError(
      `name must contain between 1 and ${PRODUCT_NAME_MAX_LENGTH} characters`,
    );
  }
  const countries = [...new Set(input.countries)];
  if (
    countries.length > MAX_COUNTRIES_PER_MARKET ||
    countries.some((country) => !COUNTRY_PATTERN.test(country))
  ) {
    throw new CatalogInvalidError('countries are ISO 3166-1 alpha-2 codes (FR)');
  }
  if (!CURRENCY_PATTERN.test(input.currency)) {
    throw new CatalogInvalidError('currency must be an ISO 4217 code (EUR)');
  }
  return { name, countries: countries.toSorted(), currency: input.currency };
}

// A commercial zone where prices apply. Independent from the locale (the language of the
// content) and decided by the caller: Platform never infers it.
export class Market {
  private constructor(private state: MarketState) {}

  static create(input: {
    id: string;
    key: string;
    name: string;
    countries: string[];
    currency: string;
    now: Date;
  }): Market {
    if (!MARKET_KEY_PATTERN.test(input.key)) {
      throw new CatalogInvalidError('key must contain letters, digits, `_` or `-` (32 at most)');
    }
    return new Market({
      id: input.id,
      key: input.key,
      ...assertContent(input),
      active: true,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: MarketState): Market {
    return new Market({ ...state, countries: [...state.countries] });
  }

  change(input: { name?: string; countries?: string[]; active?: boolean }, now: Date): void {
    const content = assertContent({
      name: input.name ?? this.state.name,
      countries: input.countries ?? this.state.countries,
      currency: this.state.currency,
    });
    this.state = {
      ...this.state,
      ...content,
      active: input.active ?? this.state.active,
      updatedAt: now,
    };
  }

  get id(): string {
    return this.state.id;
  }

  get key(): string {
    return this.state.key;
  }

  get currency(): string {
    return this.state.currency;
  }

  get countries(): string[] {
    return [...this.state.countries];
  }

  get active(): boolean {
    return this.state.active;
  }

  toState(): MarketState {
    return { ...this.state, countries: [...this.state.countries] };
  }
}
