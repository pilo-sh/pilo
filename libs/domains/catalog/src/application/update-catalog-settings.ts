import { OfferGroupNotFoundError } from '../domain/errors.js';
import type {
  CatalogSettingsInput,
  CatalogSettingsRepository,
  CatalogSettingsView,
  Clock,
  OfferGroupRepository,
} from './catalog.types.js';

// Fields left out keep their value.
export class UpdateCatalogSettings {
  constructor(
    private readonly settings: CatalogSettingsRepository,
    private readonly groups: OfferGroupRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CatalogSettingsInput): Promise<CatalogSettingsView> {
    const settings = await this.settings.get();
    const { primaryGroupKey, ...changes } = input;
    let primaryGroupId: string | null | undefined;
    if (primaryGroupKey === null) {
      primaryGroupId = null;
    } else if (primaryGroupKey !== undefined) {
      const group = await this.groups.findByKey(primaryGroupKey);
      if (!group) {
        throw new OfferGroupNotFoundError();
      }
      primaryGroupId = group.id;
    }
    settings.change(
      { ...changes, ...(primaryGroupId === undefined ? {} : { primaryGroupId }) },
      this.clock(),
    );
    await this.settings.save(settings);
    const group = settings.primaryGroupId
      ? await this.groups.findById(settings.primaryGroupId)
      : null;
    return { settings, primaryGroupKey: group?.key ?? null };
  }
}
