import { DAY_IN_MS, DAYS_PER_WEEK, MONTHS_PER_YEAR } from './catalog.constants.js';
import type { AllocationCadence, Period, PriceInterval } from './catalog.types.js';

// Adds whole months, clamping to the last day of the target month (Jan 31 + 1 month = Feb 28).
function addMonths(date: Date, months: number): Date {
  const target = new Date(date);
  const day = date.getUTCDate();
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target;
}

// The k-th boundary of a cadence anchored at `anchor`, always computed from the anchor so
// that clamped months do not drift.
export function boundary(
  anchor: Date,
  cadence: Exclude<AllocationCadence, 'once'> | PriceInterval,
  count: number,
  index: number,
): Date {
  if (cadence === 'week') {
    return new Date(anchor.getTime() + index * count * DAYS_PER_WEEK * DAY_IN_MS);
  }
  const months = cadence === 'year' ? MONTHS_PER_YEAR : 1;
  return addMonths(anchor, index * count * months);
}

function estimateIndex(
  anchor: Date,
  cadence: Exclude<AllocationCadence, 'once'> | PriceInterval,
  count: number,
  at: Date,
): number {
  if (cadence === 'week') {
    return Math.floor((at.getTime() - anchor.getTime()) / (count * DAYS_PER_WEEK * DAY_IN_MS));
  }
  const months =
    (at.getUTCFullYear() - anchor.getUTCFullYear()) * MONTHS_PER_YEAR +
    (at.getUTCMonth() - anchor.getUTCMonth());
  return Math.floor(months / (count * (cadence === 'year' ? MONTHS_PER_YEAR : 1)));
}

// The period of a cadence (anchored at `anchor`) that contains `at` (the first one before
// the anchor).
export function periodAt(
  anchor: Date,
  cadence: Exclude<AllocationCadence, 'once'> | PriceInterval,
  count: number,
  at: Date,
): Period & { index: number } {
  let index = Math.max(0, estimateIndex(anchor, cadence, count, at));
  while (index > 0 && boundary(anchor, cadence, count, index) > at) {
    index -= 1;
  }
  while (boundary(anchor, cadence, count, index + 1) <= at) {
    index += 1;
  }
  return {
    index,
    start: boundary(anchor, cadence, count, index),
    end: boundary(anchor, cadence, count, index + 1),
  };
}

// Periods of a cadence whose start falls within [from, to].
export function periodsStartingBetween(
  anchor: Date,
  cadence: Exclude<AllocationCadence, 'once'>,
  from: Date,
  to: Date,
): Period[] {
  const periods: Period[] = [];
  let { index } = periodAt(anchor, cadence, 1, from);
  for (;;) {
    const start = boundary(anchor, cadence, 1, index);
    if (start > to) {
      return periods;
    }
    if (start >= from) {
      periods.push({ start, end: boundary(anchor, cadence, 1, index + 1) });
    }
    index += 1;
  }
}
