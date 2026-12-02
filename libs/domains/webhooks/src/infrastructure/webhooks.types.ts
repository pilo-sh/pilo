import type { LookupAddress } from 'node:dns';

// Resolves a host name to every address it has (node:dns by default; a fake in tests).
export type Resolver = (hostname: string) => Promise<LookupAddress[]>;
