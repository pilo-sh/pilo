import { MAX_SUPPORTED_LOCALES } from './catalog.constants.js';
import type { CatalogSettingsState, ChangeTiming } from './catalog.types.js';
import { CatalogInvalidError } from './errors.js';
import { assertLocale } from './product-translation.js';

// Catalog settings of the instance: primary group, locales and plan transition policies.
export class CatalogSettings {
  private constructor(private state: CatalogSettingsState) {}

  static initial(): CatalogSettings {
    return new CatalogSettings({
      primaryGroupId: null,
      defaultLocale: 'en',
      supportedLocales: [],
      upgradeTiming: 'IMMEDIATE',
      downgradeTiming: 'NEXT_PERIOD',
      updatedAt: null,
    });
  }

  static restore(state: CatalogSettingsState): CatalogSettings {
    return new CatalogSettings(structuredClone(state));
  }

  // Fields left out keep their value.
  change(changes: Partial<Omit<CatalogSettingsState, 'updatedAt'>>, now: Date): void {
    const next = { ...this.state, ...changes, updatedAt: now };
    assertLocale(next.defaultLocale);
    next.supportedLocales = [...new Set(next.supportedLocales.map(assertLocale))];
    if (next.supportedLocales.length > MAX_SUPPORTED_LOCALES) {
      throw new CatalogInvalidError(`At most ${MAX_SUPPORTED_LOCALES} supported locales`);
    }
    if (next.supportedLocales.length > 0 && !next.supportedLocales.includes(next.defaultLocale)) {
      throw new CatalogInvalidError('defaultLocale must be one of the supported locales');
    }
    this.state = next;
  }

  get primaryGroupId(): string | null {
    return this.state.primaryGroupId;
  }

  get defaultLocale(): string {
    return this.state.defaultLocale;
  }

  // Translations are written in supported locales only, when the instance lists them.
  assertSupported(locale: string): void {
    assertLocale(locale);
    if (this.state.supportedLocales.length > 0 && !this.state.supportedLocales.includes(locale)) {
      throw new CatalogInvalidError(`Locale "${locale}" is not supported by the instance`);
    }
  }

  timingFor(isUpgrade: boolean): ChangeTiming {
    return isUpgrade ? this.state.upgradeTiming : this.state.downgradeTiming;
  }

  toState(): CatalogSettingsState {
    return structuredClone(this.state);
  }
}
