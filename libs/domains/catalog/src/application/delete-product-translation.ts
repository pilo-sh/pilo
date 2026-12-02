import {
  ProductNotFoundError,
  RevisionNotFoundError,
  TranslationNotFoundError,
} from '../domain/errors.js';
import type {
  ProductRepository,
  ProductRevisionRepository,
  ProductTranslationRepository,
  TranslationInput,
} from './catalog.types.js';

export class DeleteProductTranslation {
  constructor(
    private readonly products: ProductRepository,
    private readonly revisions: ProductRevisionRepository,
    private readonly translations: ProductTranslationRepository,
  ) {}

  async execute(input: TranslationInput): Promise<void> {
    const product = await this.products.findByKey(input.productKey);
    const revision = product ? await this.revisions.findByNumber(product.id, input.revision) : null;
    if (!product) {
      throw new ProductNotFoundError();
    }
    if (!revision) {
      throw new RevisionNotFoundError();
    }
    if (!(await this.translations.delete(revision.id, input.locale))) {
      throw new TranslationNotFoundError();
    }
  }
}
