import { OUTBOUND_ADDRESS_REFUSED_CODE } from './outbound.constants.js';

// A destination in the instance's own network or a special range. Its message never carries the
// host or what it resolved to: it may be shown to the person who set the destination.
export class OutboundAddressRefusedError extends Error {
  readonly code = OUTBOUND_ADDRESS_REFUSED_CODE;

  constructor() {
    super('The destination is a private, loopback, link-local or reserved address');
    this.name = 'OutboundAddressRefusedError';
  }
}
