import type { CatalogSettingsState, ChangeTiming } from './catalog.types.js';

// Catalog settings of the instance: the default plan and plan transition policies.
export class CatalogSettings {
  private constructor(private state: CatalogSettingsState) {}

  static initial(): CatalogSettings {
    return new CatalogSettings({
      defaultPlan: null,
      upgradeTiming: 'IMMEDIATE',
      downgradeTiming: 'NEXT_PERIOD',
      updatedAt: null,
    });
  }

  static restore(state: CatalogSettingsState): CatalogSettings {
    return new CatalogSettings(structuredClone(state));
  }

  change(changes: Partial<Omit<CatalogSettingsState, 'updatedAt'>>, now: Date): void {
    this.state = { ...this.state, ...changes, updatedAt: now };
  }

  get defaultPlan(): CatalogSettingsState['defaultPlan'] {
    return this.state.defaultPlan;
  }

  timingFor(isUpgrade: boolean): ChangeTiming {
    return isUpgrade ? this.state.upgradeTiming : this.state.downgradeTiming;
  }

  toState(): CatalogSettingsState {
    return structuredClone(this.state);
  }
}
