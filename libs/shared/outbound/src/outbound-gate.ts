import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { isIP, type LookupFunction } from 'node:net';
import { canonicalHost, isPrivateAddress, isPrivateHost } from './address.js';
import { createGuardedFetch } from './guarded-fetch.js';
import { OUTBOUND_ADDRESS_REFUSED_CODE } from './outbound.constants.js';
import { OutboundAddressRefusedError } from './outbound.errors.js';
import type {
  Fetch,
  GuardedFetchOptions,
  OutboundInstanceMode,
  OutboundPolicy,
  Resolver,
} from './outbound.types.js';
import { runWithFetch } from './scoped-fetch.js';

function systemResolver(hostname: string): Promise<LookupAddress[]> {
  return new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true }, (error, addresses) =>
      error ? reject(error) : resolve(addresses),
    );
  });
}

function codedError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

// The one place that decides whether the server may connect to a destination an application set
// (docs/SECURITY.md → Outbound connections). It knows the instance's policy; a caller only says
// whether the operator of a self-hosted instance chose to allow private addresses there.
//
// Two moments, one rule: `assertHost` when a setting is saved, and `lookup` / `resolve` / `fetch`
// when the connection is made, on the addresses the socket then uses, so that a name whose
// resolution changes in between (rebinding) is refused too.
export class OutboundGate {
  constructor(
    readonly policy: OutboundPolicy,
    private readonly resolver: Resolver = systemResolver,
  ) {}

  // Whether private addresses may be reached: never on a `public-only` instance, the operator's
  // choice otherwise (true where the instance has no setting for it).
  allowsPrivate(operatorChoice = true): boolean {
    return this.policy === 'operator-choice' && operatorChoice;
  }

  // Saving a setting: refuses a host that is private as written, or that resolves to a private
  // address now. A name that does not resolve yet is accepted: it is checked again at each
  // connection, which is the check that counts.
  async assertHost(host: string, operatorChoice = true): Promise<void> {
    if (this.allowsPrivate(operatorChoice)) {
      return;
    }
    if (isPrivateHost(host)) {
      throw new OutboundAddressRefusedError();
    }
    const name = canonicalHost(host);
    if (name === null || isIP(name) !== 0) {
      return;
    }
    const addresses = await this.resolver(name).catch(() => []);
    if (addresses.some((entry) => isPrivateAddress(entry.address))) {
      throw new OutboundAddressRefusedError();
    }
  }

  // Connecting: every address of the host, all of them checked. The caller connects to one of
  // these addresses, never to the name again. Throws OutboundAddressRefusedError, or the
  // resolver's error.
  async resolve(host: string, operatorChoice = true): Promise<LookupAddress[]> {
    const allowed = this.allowsPrivate(operatorChoice);
    const name = canonicalHost(host);
    if (name === null) {
      throw new OutboundAddressRefusedError();
    }
    const family = isIP(name);
    const addresses = family === 0 ? await this.resolver(name) : [{ address: name, family }];
    if (!allowed && addresses.some((entry) => isPrivateAddress(entry.address))) {
      throw new OutboundAddressRefusedError();
    }
    if (addresses.length === 0) {
      throw codedError('ENOTFOUND');
    }
    return addresses;
  }

  // Connecting through node:net, node:tls, node:http or node:https: their `lookup` option. The
  // socket connects to what this returns, so the address checked is the address used. A refusal
  // is an error whose code is OUTBOUND_ADDRESS_REFUSED. Node never calls it for a literal IP
  // address: the caller checks those with `refusesLiteral` first.
  lookup(operatorChoice = true): LookupFunction {
    return (hostname, options, callback) => {
      this.resolve(hostname, operatorChoice).then(
        (addresses) => {
          const [first] = addresses;
          if (options.all) {
            callback(null, addresses);
          } else {
            callback(null, first?.address ?? '', first?.family ?? 0);
          }
        },
        (error: NodeJS.ErrnoException) =>
          callback(
            error instanceof OutboundAddressRefusedError
              ? codedError(OUTBOUND_ADDRESS_REFUSED_CODE)
              : error,
            '',
            0,
          ),
      );
    };
  }

  // Whether a URL's host is a literal IP address that may not be reached.
  refusesLiteral(hostname: string, operatorChoice = true): boolean {
    const host = canonicalHost(hostname);
    return (
      !this.allowsPrivate(operatorChoice) &&
      (host === null || isIP(host) !== 0) &&
      isPrivateHost(hostname)
    );
  }

  // A fetch that connects only to checked addresses and follows no redirect.
  fetch(options: GuardedFetchOptions = {}, operatorChoice = true): Fetch {
    return createGuardedFetch(
      {
        lookup: this.lookup(operatorChoice),
        refusesLiteral: (hostname) => this.refusesLiteral(hostname, operatorChoice),
      },
      options,
    );
  }

  // Runs code whose HTTP calls cannot be handed a fetch (a library calling the global one): on a
  // `public-only` instance every fetch it makes, however deep, is the guarded one. Elsewhere it
  // runs unchanged.
  run<T>(work: () => Promise<T>): Promise<T> {
    return this.allowsPrivate() ? work() : runWithFetch(this.fetch(), work);
  }
}

// The policy of an instance, from who runs it (ADR-022 § 8).
export function outboundPolicyFor(mode: OutboundInstanceMode): OutboundPolicy {
  return mode === 'operated' ? 'public-only' : 'operator-choice';
}
