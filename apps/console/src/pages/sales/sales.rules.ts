import type { DateRange } from '@shadcnstack/react/components/range-calendar';
import type { SalesRange } from './sales.types';

// A picked range as the API reads it: its first day, and the day after its last (`to` is
// excluded). A range still being picked (one day) filters that day.
export function salesRange(range: DateRange): SalesRange {
  const { start, end } = range;
  if (!start) return { from: '', to: '' };
  return { from: start.toString(), to: (end ?? start).add({ days: 1 }).toString() };
}

// Whether two sets of list filters are the same: a refused export is said only while the list
// still shows what was exported.
export function sameFilters(a: object | undefined, b: object): boolean {
  return a !== undefined && JSON.stringify(a) === JSON.stringify(b);
}
