import { OutboundAddressRefusedError, type OutboundGate } from '@pilo/outbound';
import type { OAuthDestinations } from '../application/identity.types.js';

// The instance's outbound policy applied to the URLs of OAuth providers (docs/SECURITY.md →
// Outbound connections). Where private addresses may be reached (a self-hosted instance: a local
// identity provider), every URL is accepted, as before.
export class GatedOAuthDestinations implements OAuthDestinations {
  constructor(private readonly gate: OutboundGate) {}

  async allows(url: string): Promise<boolean> {
    if (this.gate.allowsPrivate()) {
      return true;
    }
    const { hostname, username, password } = new URL(url);
    if (username !== '' || password !== '') {
      return false;
    }
    try {
      await this.gate.assertHost(hostname);
      return true;
    } catch (error) {
      if (error instanceof OutboundAddressRefusedError) {
        return false;
      }
      throw error;
    }
  }
}
