import type { GetApiKey } from '@pilo-platform/api-keys';
import type { UsageCredentialDirectory } from '@pilo-platform/usage';

// Connects the usage domain to the api-keys domain: whether a key may be linked to a source.
export class ApiKeysCredentialDirectory implements UsageCredentialDirectory {
  constructor(private readonly getApiKey: GetApiKey) {}

  async isActive(apiKeyId: string): Promise<boolean> {
    const apiKey = await this.getApiKey.execute({ apiKeyId });
    return apiKey?.isActive ?? false;
  }
}
