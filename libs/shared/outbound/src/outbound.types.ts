import type { LookupAddress } from 'node:dns';

// What the instance lets the destinations set by an application reach (docs/SECURITY.md →
// Outbound connections). `public-only`: an operated instance, where applications share the
// operator's network; private and reserved addresses are always refused. `operator-choice`: a
// self-hosted instance, whose operator is also the one who sets the destinations.
export type OutboundPolicy = 'public-only' | 'operator-choice';

// Who runs the instance, as the configuration says it (ADR-022 § 8).
export type OutboundInstanceMode = 'self-hosted' | 'operated';

// Resolves a host name to every address it has (node:dns by default; a fake in tests).
export type Resolver = (hostname: string) => Promise<LookupAddress[]>;

export type Fetch = typeof fetch;

export interface GuardedFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
}
