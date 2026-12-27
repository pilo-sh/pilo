import { HttpError } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import type {
  CreditsView,
  RecordUsageResult,
  MeterView,
  SourceView,
  UsageReportRow,
} from '../../application/usage.types.js';
import {
  AccessPendingError,
  MeterKeyTakenError,
  MeterNotFoundError,
  OrganizationNotFoundError,
  PermissionDeniedError,
  PersonNotAuthenticatedError,
  CreditLimitExceededError,
  InsufficientCreditsError,
  ReservationClosedError,
  ReservationConflictError,
  ReservationNotFoundError,
  UnknownReservationError,
  CredentialLinkedElsewhereError,
  CredentialNotFoundError,
  SourceForbiddenError,
  SourceKeyTakenError,
  SourceNotFoundError,
  UnknownMeterError,
  UnknownSourceError,
  UsageEventConflictError,
  UsageInvalidError,
} from '../../domain/errors.js';
import type { Meter } from '../../domain/meter.js';
import { fromMicro } from '../../domain/micro.js';
import type { PricingVersion } from '../../domain/pricing-version.js';
import type { CreditReservation } from '../../domain/credit-reservation.js';
import type { UsageSettings } from '../../domain/usage-settings.js';
import type { LedgerEntryState, UsageEventState } from '../../domain/usage.types.js';
import { ORGANIZATION_ID_PREFIX, USAGE_ERROR_CODES } from './usage.constants.js';
import type {
  CreditsResponse,
  LedgerResponse,
  MeterListResponse,
  MeterResponse,
  PricingVersionResponse,
  ReservationResponse,
  SourceResponse,
  UsageEventResponse,
  AdminUsageEventListResponse,
  UsageReportResponse,
  UsageSettingsResponse,
} from './usage.types.js';

export function toMeterResponse(meter: Meter): MeterResponse {
  const { key, unit, description, active, createdAt, updatedAt } = meter.toState();
  return {
    key,
    unit,
    description,
    active,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export function toMeterListResponse(views: MeterView[]): MeterListResponse {
  return {
    items: views.map(({ meter, activity }) => ({
      ...toMeterResponse(meter),
      activity: {
        events: activity.lines,
        quantity: fromMicro(activity.quantityMicro),
        lastEventDay: activity.lastDay,
      },
    })),
  };
}

export function toSourceResponse({ source, credentials }: SourceView): SourceResponse {
  const { key, displayName, active, createdAt, updatedAt } = source.toState();
  return {
    key,
    displayName,
    active,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    credentials,
  };
}

export function toPricingVersionResponse(version: PricingVersion): PricingVersionResponse {
  const { number, rules, publishedAt } = version.toState();
  return {
    number,
    rules: rules.map(({ meter, dimensions, rateMicro, priority }) => ({
      meter,
      dimensions,
      rate: fromMicro(rateMicro),
      priority,
    })),
    publishedAt: publishedAt.toISOString(),
  };
}

export function toUsageSettingsResponse(settings: UsageSettings): UsageSettingsResponse {
  const { updatedAt, debtLimitMicro, ...state } = settings.toState();
  return {
    ...state,
    debtLimit: fromMicro(debtLimitMicro),
    updatedAt: updatedAt?.toISOString() ?? null,
  };
}

export function toUsageEventResponse(result: RecordUsageResult): UsageEventResponse {
  const state = result.event.toState();
  return {
    id: state.id,
    source: state.source,
    eventId: state.externalId,
    organizationId: state.organizationId,
    pricingVersion: state.pricingVersion,
    credits: fromMicro(state.costMicro),
    items: state.items.map((item) => ({
      meter: item.meter,
      quantity: fromMicro(item.quantityMicro),
      dimensions: item.dimensions,
      rate: item.rateMicro === null ? null : fromMicro(item.rateMicro),
      credits: fromMicro(item.costMicro),
    })),
    available: fromMicro(result.availableMicro),
  };
}

export function toCreditsResponse(view: CreditsView): CreditsResponse {
  return {
    unitName: view.unitName,
    available: fromMicro(view.availableMicro),
    reserved: fromMicro(view.reservedMicro),
    nextExpiry: view.nextExpiry
      ? { at: view.nextExpiry.at.toISOString(), amount: fromMicro(view.nextExpiry.amountMicro) }
      : null,
    debt: fromMicro(view.debtMicro),
    period: view.period
      ? { start: view.period.start.toISOString(), end: view.period.end.toISOString() }
      : null,
    allowance: fromMicro(view.allowanceMicro),
    used: fromMicro(view.usedMicro),
    included: view.included.map((inclusion) => {
      const used = fromMicro(inclusion.usedMicro);
      return {
        meter: inclusion.meter,
        amount: inclusion.amount,
        used,
        remaining: Math.max(0, inclusion.amount - used),
        periodStart: inclusion.periodStart.toISOString(),
        periodEnd: inclusion.periodEnd.toISOString(),
      };
    }),
  };
}

export function toLedgerResponse(entries: LedgerEntryState[]): LedgerResponse {
  return {
    items: entries.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      credits: fromMicro(entry.amountMicro),
      grantId: entry.grantId,
      usageEventId: entry.usageEventId,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}

export function toUsageReportItem(row: UsageReportRow): UsageReportResponse['items'][number] {
  return {
    key: row.key,
    quantity: fromMicro(row.quantityMicro),
    credits: fromMicro(row.costMicro),
    lines: row.lines,
  };
}

export function toReservationResponse(reservation: CreditReservation): ReservationResponse {
  const state = reservation.toState();
  return {
    id: state.id,
    organizationId: state.organizationId,
    source: state.sourceKey,
    idempotencyKey: state.idempotencyKey,
    reference: state.reference,
    status: state.status,
    amount: fromMicro(state.amountMicro),
    consumed: fromMicro(state.consumedMicro),
    held: fromMicro(reservation.heldMicro(new Date())),
    expiresAt: state.expiresAt.toISOString(),
    createdAt: state.createdAt.toISOString(),
    closedAt: state.closedAt?.toISOString() ?? null,
  };
}

// Malformed ids are not found, like unknown ones.
export function assertOrganizationId(id: string): void {
  if (!id.startsWith(`${ORGANIZATION_ID_PREFIX}_`) || !ID_PATTERN.test(id)) {
    throw new HttpError(404, USAGE_ERROR_CODES.organizationNotFound, 'Organization not found');
  }
}

export function toUsageHttpError(error: unknown): unknown {
  const statuses: [new (...args: never[]) => Error, number, string][] = [
    [PersonNotAuthenticatedError, 401, USAGE_ERROR_CODES.sessionInvalid],
    [AccessPendingError, 403, USAGE_ERROR_CODES.accessPending],
    [OrganizationNotFoundError, 404, USAGE_ERROR_CODES.organizationNotFound],
    [MeterNotFoundError, 404, USAGE_ERROR_CODES.meterNotFound],
    [MeterKeyTakenError, 409, USAGE_ERROR_CODES.meterKeyTaken],
    [UnknownMeterError, 422, USAGE_ERROR_CODES.unknownMeter],
    [SourceNotFoundError, 404, USAGE_ERROR_CODES.sourceNotFound],
    [SourceKeyTakenError, 409, USAGE_ERROR_CODES.sourceKeyTaken],
    [UnknownSourceError, 422, USAGE_ERROR_CODES.unknownSource],
    [SourceForbiddenError, 403, USAGE_ERROR_CODES.sourceForbidden],
    [CredentialNotFoundError, 404, USAGE_ERROR_CODES.apiKeyNotFound],
    [CredentialLinkedElsewhereError, 409, USAGE_ERROR_CODES.apiKeyAlreadyLinked],
    [UsageEventConflictError, 409, USAGE_ERROR_CODES.eventConflict],
    [CreditLimitExceededError, 422, USAGE_ERROR_CODES.creditLimitExceeded],
    [ReservationNotFoundError, 404, USAGE_ERROR_CODES.reservationNotFound],
    [UnknownReservationError, 422, USAGE_ERROR_CODES.unknownReservation],
    [ReservationConflictError, 409, USAGE_ERROR_CODES.reservationConflict],
    [UsageInvalidError, 400, USAGE_ERROR_CODES.invalidRequest],
  ];
  if (error instanceof InsufficientCreditsError) {
    return new HttpError(402, USAGE_ERROR_CODES.insufficientCredits, error.message, {
      details: { available: fromMicro(error.capacityMicro) },
    });
  }
  if (error instanceof ReservationClosedError) {
    return new HttpError(409, USAGE_ERROR_CODES.reservationClosed, error.message, {
      details: { status: error.status },
    });
  }
  if (error instanceof PermissionDeniedError) {
    return new HttpError(403, USAGE_ERROR_CODES.forbidden, error.message, {
      details: { permission: error.permission },
    });
  }
  const match = statuses.find(([type]) => error instanceof type);
  return match && error instanceof Error ? new HttpError(match[1], match[2], error.message) : error;
}

// The admin's recent usage events of an organization (#534).
export function toAdminUsageEventListResponse(
  events: UsageEventState[],
): AdminUsageEventListResponse {
  return {
    items: events.map((state) => ({
      id: state.id,
      source: state.source,
      eventId: state.externalId,
      projectId: state.projectId,
      occurredAt: state.occurredAt.toISOString(),
      recordedAt: state.recordedAt.toISOString(),
      pricingVersion: state.pricingVersion,
      credits: fromMicro(state.costMicro),
      items: state.items.map((item) => ({
        meter: item.meter,
        quantity: fromMicro(item.quantityMicro),
        dimensions: item.dimensions,
        rate: item.rateMicro === null ? null : fromMicro(item.rateMicro),
        credits: fromMicro(item.costMicro),
      })),
      metadata: state.metadata,
    })),
  };
}
