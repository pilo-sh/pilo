import type { UsageSource } from '../domain/usage-source.js';
import type { UsageSourceRepository } from './usage.types.js';

export class ListSources {
  constructor(private readonly sources: UsageSourceRepository) {}

  execute(): Promise<UsageSource[]> {
    return this.sources.list();
  }
}
