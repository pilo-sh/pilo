import { LOCALE_PATTERN, MAX_SUPPORTED_LOCALES } from '~/console.constants';
import type { CatalogSettings, CatalogSettingsInput } from '~/console.types';

// A language typed (« fr », « FR-fr ») as the catalog writes it: « fr », « fr-FR ».
export function normalizeLocale(typed: string): string {
  const [language = '', region] = typed.trim().replace('_', '-').split('-');
  return region === undefined
    ? language.toLowerCase()
    : `${language.toLowerCase()}-${region.toUpperCase()}`;
}

export const isLocale = (code: string) => LOCALE_PATTERN.test(code);

// What the API would refuse: a default that is no language, too many languages, or a default
// outside the supported ones when some are listed.
export function settingsProblems(form: CatalogSettingsInput): string[] {
  const supported = form.supportedLocales ?? [];
  return [
    ...(form.defaultLocale && isLocale(form.defaultLocale) ? [] : ['defaultLocale']),
    ...(supported.length > MAX_SUPPORTED_LOCALES ? ['supportedLocales'] : []),
    ...(supported.length && form.defaultLocale && !supported.includes(form.defaultLocale)
      ? ['defaultOutside']
      : []),
  ];
}

// Only what changed, so a save never rewrites a setting someone else just changed.
export function settingsChanges(
  form: Required<CatalogSettingsInput>,
  stored: CatalogSettings,
): CatalogSettingsInput {
  const changes: CatalogSettingsInput = {};
  if (form.primaryGroupKey !== stored.primaryGroupKey) {
    changes.primaryGroupKey = form.primaryGroupKey;
  }
  if (form.defaultLocale !== stored.defaultLocale) {
    changes.defaultLocale = form.defaultLocale;
  }
  if (form.supportedLocales.join() !== stored.supportedLocales.join()) {
    changes.supportedLocales = form.supportedLocales;
  }
  if (form.upgradeTiming !== stored.upgradeTiming) {
    changes.upgradeTiming = form.upgradeTiming;
  }
  if (form.downgradeTiming !== stored.downgradeTiming) {
    changes.downgradeTiming = form.downgradeTiming;
  }
  return changes;
}
