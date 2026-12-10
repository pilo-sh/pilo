import { ProductNotFoundError, RevisionNotFoundError } from '../domain/errors.js';
import { ProductTranslation } from '../domain/product-translation.js';
import type {
  CatalogSettingsRepository,
  Clock,
  ProductChanges,
  ProductRepository,
  ProductRevisionRepository,
  ProductTranslationRepository,
  TranslationWrite,
} from './catalog.types.js';

// Writes or corrects how a revision is described in a locale; no new revision is needed.
export class PutProductTranslation {
  constructor(
    private readonly products: ProductRepository,
    private readonly revisions: ProductRevisionRepository,
    private readonly translations: ProductTranslationRepository,
    private readonly settings: CatalogSettingsRepository,
    private readonly clock: Clock = () => new Date(),
    private readonly changes?: ProductChanges,
  ) {}

  async execute(input: TranslationWrite): Promise<ProductTranslation> {
    const product = await this.products.findByKey(input.productKey);
    if (!product) {
      throw new ProductNotFoundError();
    }
    const revision = await this.revisions.findByNumber(product.id, input.revision);
    if (!revision) {
      throw new RevisionNotFoundError();
    }
    (await this.settings.get()).assertSupported(input.locale);
    const translation = ProductTranslation.write({
      revisionId: revision.id,
      locale: input.locale,
      content: input.content,
      now: this.clock(),
    });
    await this.translations.put(translation);
    await this.changes?.productChanged(product.id);
    return translation;
  }
}
