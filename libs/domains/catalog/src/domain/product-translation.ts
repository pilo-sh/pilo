import {
  DESCRIPTION_MAX_LENGTH,
  HIGHLIGHT_MAX_LENGTH,
  LOCALE_PATTERN,
  LOCALE_SEPARATOR,
  MAX_HIGHLIGHTS,
  SHORT_DESCRIPTION_MAX_LENGTH,
  TRANSLATION_NAME_MAX_LENGTH,
} from './catalog.constants.js';
import type { ProductTranslationState, TranslationContent } from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';

export function assertLocale(locale: string): string {
  if (!LOCALE_PATTERN.test(locale)) {
    throw new CatalogInvalidError(`Invalid locale "${locale}" (fr, fr-FR)`);
  }
  return locale;
}

function optionalText(value: string | null, max: number, field: string): string | null {
  const trimmed = value?.trim() ?? '';
  if (trimmed.length > max) {
    throw new CatalogInvalidError(`${field} must contain at most ${max} characters`);
  }
  return trimmed.length > 0 ? trimmed : null;
}

// How a product revision is described in one locale. Editorial: it can be corrected at any
// time without a new revision (the revision freezes entitlements and allocations only).
export class ProductTranslation {
  private constructor(private readonly state: ProductTranslationState) {}

  static write(input: {
    revisionId: string;
    locale: string;
    content: TranslationContent;
    now: Date;
  }): ProductTranslation {
    const name = input.content.name.trim();
    if (name.length === 0 || name.length > TRANSLATION_NAME_MAX_LENGTH) {
      throw new CatalogInvalidError(
        `name must contain between 1 and ${TRANSLATION_NAME_MAX_LENGTH} characters`,
      );
    }
    const highlights = input.content.highlights
      .map((highlight) => highlight.trim())
      .filter(Boolean);
    if (
      highlights.length > MAX_HIGHLIGHTS ||
      highlights.some((highlight) => highlight.length > HIGHLIGHT_MAX_LENGTH)
    ) {
      throw new CatalogInvalidError(
        `At most ${MAX_HIGHLIGHTS} highlights of ${HIGHLIGHT_MAX_LENGTH} characters`,
      );
    }
    return new ProductTranslation({
      revisionId: input.revisionId,
      locale: assertLocale(input.locale),
      name,
      shortDescription: optionalText(
        input.content.shortDescription,
        SHORT_DESCRIPTION_MAX_LENGTH,
        'shortDescription',
      ),
      description: optionalText(input.content.description, DESCRIPTION_MAX_LENGTH, 'description'),
      highlights,
      updatedAt: input.now,
    });
  }

  static restore(state: ProductTranslationState): ProductTranslation {
    return new ProductTranslation({ ...state, highlights: [...state.highlights] });
  }

  get revisionId(): string {
    return this.state.revisionId;
  }

  get locale(): string {
    return this.state.locale;
  }

  toState(): ProductTranslationState {
    return { ...this.state, highlights: [...this.state.highlights] };
  }
}

function language(locale: string): string {
  return locale.split(LOCALE_SEPARATOR)[0] ?? locale;
}

// Deterministic fallback: the requested locale, then its language (exact `fr`, else the first
// `fr-*` in alphabetical order), then the default locale and its language. null when none.
export function resolveTranslation(
  translations: ProductTranslation[],
  requested: string | null,
  defaultLocale: string,
): ProductTranslation | null {
  const byLocale = new Map(translations.map((translation) => [translation.locale, translation]));
  const sorted = translations.toSorted((a, b) => a.locale.localeCompare(b.locale));
  const candidates = [requested, defaultLocale].filter(
    (locale): locale is string => locale !== null,
  );
  for (const locale of candidates) {
    const exact = byLocale.get(locale);
    if (exact) {
      return exact;
    }
    const base = language(locale);
    const sameLanguage =
      byLocale.get(base) ?? sorted.find((translation) => language(translation.locale) === base);
    if (sameLanguage) {
      return sameLanguage;
    }
  }
  return null;
}
