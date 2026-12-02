import type {
  CatalogSettingsRepository,
  CatalogSettingsView,
  ProductGroupRepository,
} from './catalog.types.js';

export class GetCatalogSettings {
  constructor(
    private readonly settings: CatalogSettingsRepository,
    private readonly groups: ProductGroupRepository,
  ) {}

  async execute(): Promise<CatalogSettingsView> {
    const settings = await this.settings.get();
    const group = settings.primaryGroupId
      ? await this.groups.findById(settings.primaryGroupId)
      : null;
    return { settings, primaryGroupKey: group?.key ?? null };
  }
}
