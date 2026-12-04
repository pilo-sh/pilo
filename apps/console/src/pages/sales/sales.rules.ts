import type { DateRange } from '@shadcnstack/react/components/range-calendar';
import type { SalesRange } from './sales.types';

// A picked range as the API reads it: its first day, and the day after its last (`to` is
// excluded). A range still being picked (one day) filters that day.
export function salesRange(range: DateRange): SalesRange {
  const { start, end } = range;
  if (!start) return { from: '', to: '' };
  return { from: start.toString(), to: (end ?? start).add({ days: 1 }).toString() };
}
