export class UsageInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageInvalidError';
  }
}

export class MeterNotFoundError extends Error {
  constructor() {
    super('Meter not found');
    this.name = 'MeterNotFoundError';
  }
}

export class MeterKeyTakenError extends Error {
  constructor() {
    super('A meter with this key already exists');
    this.name = 'MeterKeyTakenError';
  }
}

// Never lose consumption silently: an event on an unknown or inactive meter is refused.
export class UnknownMeterError extends Error {
  constructor(readonly meter: string) {
    super(`Unknown or inactive meter "${meter}"`);
    this.name = 'UnknownMeterError';
  }
}

export class SourceNotFoundError extends Error {
  constructor() {
    super('Usage source not found');
    this.name = 'SourceNotFoundError';
  }
}

export class SourceKeyTakenError extends Error {
  constructor() {
    super('A usage source with this key already exists');
    this.name = 'SourceKeyTakenError';
  }
}

export class UnknownSourceError extends Error {
  constructor(readonly source: string) {
    super(`Unknown or inactive usage source "${source}"`);
    this.name = 'UnknownSourceError';
  }
}

// An amount of credits, or a result computed from amounts, leaves the safe integer range of
// micro-credits (MAX_SAFE_UNITS).
export class CreditLimitExceededError extends Error {
  constructor(what: string) {
    super(`${what} exceeds the technical limit of Platform (about 9 billion credits)`);
  }
}

export class CredentialNotFoundError extends Error {
  constructor() {
    super('API key not found or revoked');
  }
}

export class CredentialLinkedElsewhereError extends Error {
  constructor(readonly sourceKey: string) {
    super(`This API key already reports for the usage source "${sourceKey}"`);
  }
}

// The authenticated API key may not report for this source.
export class SourceForbiddenError extends Error {}

// The reservation does not fit in the reservable capacity (in micro-credits).
export class InsufficientCreditsError extends Error {
  constructor(readonly capacityMicro: number) {
    super('Not enough credits to reserve this amount');
  }
}

export class ReservationNotFoundError extends Error {
  constructor() {
    super('Reservation not found');
  }
}

// A usage event names a reservation that does not exist for this organization and source.
export class UnknownReservationError extends Error {
  constructor(reservationId: string) {
    super(`Unknown reservation "${reservationId}"`);
  }
}

export class ReservationConflictError extends Error {
  constructor() {
    super('This idempotency key was already used with a different content');
  }
}

// Settling a released or expired reservation, or releasing a settled one.
export class ReservationClosedError extends Error {
  constructor(readonly status: string) {
    super(`This reservation is already ${status.toLowerCase()}`);
  }
}

export class UsageEventConflictError extends Error {
  constructor() {
    super('This event id was already used with a different content');
    this.name = 'UsageEventConflictError';
  }
}

export class OrganizationNotFoundError extends Error {
  constructor() {
    super('Organization not found');
    this.name = 'OrganizationNotFoundError';
  }
}

export class PersonNotAuthenticatedError extends Error {
  constructor() {
    super('The session is invalid or has expired');
    this.name = 'PersonNotAuthenticatedError';
  }
}

export class AccessPendingError extends Error {
  constructor() {
    super('This account is on the waitlist: access is not granted yet');
    this.name = 'AccessPendingError';
  }
}

export class PermissionDeniedError extends Error {
  constructor(readonly permission: string) {
    super(`Permission "${permission}" is required`);
    this.name = 'PermissionDeniedError';
  }
}
