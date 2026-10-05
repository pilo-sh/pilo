import { DAY_IN_MS } from './catalog.constants.js';
import type {
  AllocationDefinition,
  AllocationState,
  AllocationToGrant,
  Period,
} from './catalog.types.js';
import { periodAt, periodsStartingBetween } from './periods.js';

function expiresAt(
  definition: AllocationDefinition,
  period: Period | null,
  grantedAt: Date,
): Date | null {
  switch (definition.expiration) {
    case 'end_of_period': {
      return period?.end ?? null;
    }
    case 'after': {
      return new Date(grantedAt.getTime() + Number(definition.expirationDays) * DAY_IN_MS);
    }
    default: {
      return null;
    }
  }
}

// The allocation period of a definition containing `at` (one-time: the whole subscription).
export function allocationPeriod(
  definition: AllocationDefinition,
  anchor: Date,
  at: Date,
): Period | null {
  return definition.cadence === 'once' ? null : periodAt(anchor, definition.cadence, 1, at);
}

// Recurring allocations whose period starts within [from, to], granted at their start.
// Idempotent through their key.
export function recurringAllocations(input: {
  ownerId: string;
  definitions: AllocationDefinition[];
  quantity: number;
  anchor: Date;
  from: Date;
  to: Date;
  reason: 'start' | 'renewal';
}): AllocationToGrant[] {
  return input.definitions.flatMap((definition) => {
    if (definition.cadence === 'once') {
      return [];
    }
    return periodsStartingBetween(input.anchor, definition.cadence, input.from, input.to).map(
      (period) => ({
        unit: definition.unit,
        amount: definition.amount * input.quantity,
        reason: period.start.getTime() === input.anchor.getTime() ? 'start' : input.reason,
        periodStart: period.start,
        periodEnd: period.end,
        expiresAt: expiresAt(definition, period, period.start),
        idempotencyKey: `${input.ownerId}:${definition.unit}:${definition.cadence}:${period.start.toISOString()}`,
      }),
    );
  });
}

// One-time allocations, granted at the start of a subscription or with a purchase.
export function oneTimeAllocations(input: {
  ownerId: string;
  definitions: AllocationDefinition[];
  quantity: number;
  at: Date;
  reason: 'start' | 'purchase';
}): AllocationToGrant[] {
  return input.definitions
    .filter((definition) => definition.cadence === 'once')
    .map((definition) => ({
      unit: definition.unit,
      amount: definition.amount * input.quantity,
      reason: input.reason,
      periodStart: input.at,
      periodEnd: null,
      expiresAt: expiresAt(definition, null, input.at),
      idempotencyKey: `${input.ownerId}:${definition.unit}:once`,
    }));
}

// What a transition or revision migration applied now adds: for each definition of the new
// revision, its amount minus what was already granted for the same unit and period, when
// positive. A plan change therefore never creates credits (docs/CATALOG.md → Transitions).
export function differentialAllocations(input: {
  definitions: AllocationDefinition[];
  quantity: number;
  anchor: Date;
  now: Date;
  granted: AllocationState[];
}): AllocationToGrant[] {
  return input.definitions.flatMap((definition) => {
    const period = allocationPeriod(definition, input.anchor, input.now);
    const periodStart = period?.start ?? input.anchor;
    const already = input.granted
      .filter(
        (allocation) =>
          allocation.unit === definition.unit &&
          allocation.periodStart.getTime() === periodStart.getTime() &&
          (period === null ? allocation.periodEnd === null : allocation.periodEnd !== null),
      )
      .reduce((sum, allocation) => sum + allocation.amount, 0);
    const amount = definition.amount * input.quantity - already;
    if (amount <= 0) {
      return [];
    }
    return [
      {
        unit: definition.unit,
        amount,
        reason: 'transition' as const,
        periodStart,
        periodEnd: period?.end ?? null,
        expiresAt: expiresAt(definition, period, input.now),
        idempotencyKey: null,
      },
    ];
  });
}
