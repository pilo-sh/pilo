// Month math and date formatting shared by Calendar, RangeCalendar and the pickers on
// @internationalized/date. The grids are Sunday-first (per locale) weeks covering the whole month, padded with the real
// adjacent-month dates.
import type { DateValue } from '@internationalized/date';
import {
  DateFormatter,
  endOfMonth,
  getLocalTimeZone,
  startOfMonth,
  startOfWeek,
} from '@internationalized/date';

export function toNativeDate(date: DateValue): Date {
  return date.toDate(getLocalTimeZone());
}

/** The weeks of a month, each a full locale-aware row of 7 real dates. */
export function monthRows(month: DateValue, locale: string): DateValue[][] {
  const last = endOfMonth(month);
  let day = startOfWeek(startOfMonth(month), locale);
  const rows: DateValue[][] = [];
  while (rows.length === 0 || day.compare(last) <= 0) {
    const row: DateValue[] = [];
    for (let i = 0; i < 7; i++) {
      row.push(day);
      day = day.add({ days: 1 });
    }
    rows.push(row);
  }
  return rows;
}

/** The single-letter column heads, derived from the first rendered week. */
export function weekDays(firstRow: DateValue[], locale: string): string[] {
  const fmt = new DateFormatter(locale, { weekday: 'narrow' });
  return firstRow.map((d) => fmt.format(toNativeDate(d)));
}

/** "October 2026" — reka's headingValue. */
export function monthHeading(month: DateValue, locale: string): string {
  return new DateFormatter(locale, { month: 'long', year: 'numeric' }).format(toNativeDate(month));
}

/** "Tuesday, October 20, 2026" — the cell trigger's accessible name. */
export function dayLabel(date: DateValue, locale: string): string {
  return new DateFormatter(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(toNativeDate(date));
}

/** The twelve months of `date`'s year, like reka's createYear. */
export function monthsOfYear(date: DateValue): DateValue[] {
  const jan = startOfMonth(date.set({ month: 1 }));
  return Array.from({ length: 12 }, (_, i) => jan.add({ months: i }));
}

/** One date per year from `start` to `end` inclusive, like reka's createYearRange. */
export function yearRangeOf(start: DateValue, end: DateValue): DateValue[] {
  const list: DateValue[] = [];
  let year = start;
  while (year.year <= end.year) {
    list.push(year);
    year = year.add({ years: 1 });
  }
  return list;
}
