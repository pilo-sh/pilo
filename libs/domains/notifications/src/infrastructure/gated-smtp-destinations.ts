import { isIP } from 'node:net';
import { canonicalHost, OutboundAddressRefusedError, type OutboundGate } from '@pilo/outbound';
import type { SmtpDestinations } from '../application/notifications.types.js';
import { EmailDestinationRefusedError } from '../domain/errors.js';
import { MAIL_SUBMISSION_PORTS } from '../domain/notifications.constants.js';
import type { SmtpTarget } from './notifications.types.js';

// The instance's outbound policy applied to SMTP servers (docs/SECURITY.md → Outbound
// connections). Where private addresses may be reached (a self-hosted instance: a local relay, a
// container name), nothing is checked and nothing changes. Elsewhere the server must be public
// and answer on a mail submission port, when it is saved and at each connection.
export class GatedSmtpDestinations implements SmtpDestinations {
  constructor(private readonly gate: OutboundGate) {}

  async assertAllowed(host: string, port: number): Promise<void> {
    if (this.gate.allowsPrivate()) {
      return;
    }
    this.assertPort(port);
    await this.gate.assertHost(host).catch(refusedHost);
  }

  // What the transport connects to: the address that was just checked, with the name kept for
  // TLS (SNI and the certificate's identity), so the resolution checked is the one used.
  async target(host: string, port: number): Promise<SmtpTarget> {
    if (this.gate.allowsPrivate()) {
      return { host };
    }
    this.assertPort(port);
    const [first] = await this.gate.resolve(host).catch(refusedHost);
    const name = canonicalHost(host);
    if (!first || name === null) {
      throw new EmailDestinationRefusedError('smtpHost');
    }
    return isIP(name) === 0 ? { host: first.address, servername: name } : { host: first.address };
  }

  private assertPort(port: number): void {
    if (!MAIL_SUBMISSION_PORTS.includes(port)) {
      throw new EmailDestinationRefusedError('smtpPort');
    }
  }
}

function refusedHost(error: unknown): never {
  throw error instanceof OutboundAddressRefusedError
    ? new EmailDestinationRefusedError('smtpHost')
    : error;
}
