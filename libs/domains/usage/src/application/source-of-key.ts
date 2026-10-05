import { SourceForbiddenError, UnknownSourceError } from '../domain/errors.js';
import type { UsageSource } from '../domain/usage-source.js';
import type { UsageSourceRepository } from './usage.types.js';

// The usage source of the authenticated API key: a caller never chooses it. `declared` is the
// deprecated `source` field, checked when sent.
export async function sourceOfKey(
  sources: UsageSourceRepository,
  apiKeyId: string,
  declared?: string,
): Promise<UsageSource> {
  const source = await sources.findByCredential(apiKeyId);
  if (!source) {
    throw new SourceForbiddenError('This API key is not linked to any usage source');
  }
  if (declared !== undefined && declared !== source.key) {
    throw new SourceForbiddenError(
      `This API key reports for the usage source "${source.key}", not "${declared}"`,
    );
  }
  if (!source.active) {
    throw new UnknownSourceError(source.key);
  }
  return source;
}
