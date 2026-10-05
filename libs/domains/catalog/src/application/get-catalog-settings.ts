import type {
  CatalogSettingsRepository,
  CatalogSettingsView,
  OfferGroupRepository,
} from './catalog.types.js';

export class GetCatalogSettings {
  constructor(
    private readonly settings: CatalogSettingsRepository,
    private readonly groups: OfferGroupRepository,
  ) {}

  async execute(): Promise<CatalogSettingsView> {
    const settings = await this.settings.get();
    const group = settings.primaryGroupId
      ? await this.groups.findById(settings.primaryGroupId)
      : null;
    return { settings, primaryGroupKey: group?.key ?? null };
  }
}
