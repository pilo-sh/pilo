import type { ApiKeyDataScopeDirectory } from '@pilo-platform/api-keys';
import type { FindUsableCollections } from '@pilo-platform/data';
import { dataScopeCollection } from '@pilo-platform/http';

// Connects key creation (api-keys) to application data (ADR-014 § 5): which requested scopes are
// data scopes, by grammar, and which of them name no usable collection of this instance.
export class DataScopeDirectory implements ApiKeyDataScopeDirectory {
  constructor(private readonly usableCollections: FindUsableCollections) {}

  async classify(scopes: readonly string[]): Promise<{ dataScopes: string[]; unusable: string[] }> {
    const dataScopes = scopes.filter((scope) => dataScopeCollection(scope) !== undefined);
    const collections = [...new Set(dataScopes.map((scope) => dataScopeCollection(scope) ?? ''))];
    const usable = new Set(await this.usableCollections.execute(collections));
    return {
      dataScopes,
      unusable: dataScopes.filter((scope) => !usable.has(dataScopeCollection(scope) ?? '')),
    };
  }
}
