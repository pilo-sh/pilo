import type { CollectionRepository } from './data.types.js';

// Which of these collections may receive new keys (ADR-014 § 5): those that exist and are not
// deprecated. Used when an API key is created with data scopes.
export class FindUsableCollections {
  constructor(private readonly collections: CollectionRepository) {}

  async execute(keys: readonly string[]): Promise<string[]> {
    if (keys.length === 0) {
      return [];
    }
    const usable = new Set(
      (await this.collections.list())
        .filter((collection) => !collection.deprecated)
        .map((collection) => collection.key),
    );
    return keys.filter((key) => usable.has(key));
  }
}
