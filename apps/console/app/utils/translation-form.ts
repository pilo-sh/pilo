import {
  DESCRIPTION_MAX_LENGTH,
  HIGHLIGHT_MAX_LENGTH,
  MAX_HIGHLIGHTS,
  SHORT_DESCRIPTION_MAX_LENGTH,
  TRANSLATION_NAME_MAX_LENGTH,
} from '~/console.constants';
import type { CatalogTranslation, TranslationForm, TranslationInput } from '~/console.types';

export function translationForm(
  stored: CatalogTranslation | undefined,
  fallback: string,
): TranslationForm {
  return {
    name: stored?.name ?? fallback,
    shortDescription: stored?.shortDescription ?? '',
    description: stored?.description ?? '',
    highlights: stored?.highlights.join('\n') ?? '',
  };
}

export function translationInput(form: TranslationForm): TranslationInput {
  return {
    name: form.name.trim(),
    shortDescription: form.shortDescription.trim() || null,
    description: form.description.trim() || null,
    highlights: form.highlights
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  };
}

// What the API would refuse (libs/domains/catalog, offer-translation.ts), by field.
export function translationProblems(input: TranslationInput): string[] {
  return [
    ...(input.name && input.name.length <= TRANSLATION_NAME_MAX_LENGTH ? [] : ['name']),
    ...((input.shortDescription?.length ?? 0) <= SHORT_DESCRIPTION_MAX_LENGTH
      ? []
      : ['shortDescription']),
    ...((input.description?.length ?? 0) <= DESCRIPTION_MAX_LENGTH ? [] : ['description']),
    ...(input.highlights.length <= MAX_HIGHLIGHTS &&
    input.highlights.every((line) => line.length <= HIGHLIGHT_MAX_LENGTH)
      ? []
      : ['highlights']),
  ];
}
