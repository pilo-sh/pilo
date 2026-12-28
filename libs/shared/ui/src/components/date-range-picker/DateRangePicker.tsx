'use client';
// A date range in a field: the RangeCalendar in a popover, the chosen span written in the page's
// language. Composed from the design system's Popover, Button and RangeCalendar the way DatePicker is, so it
// follows the theme like them.
import * as React from 'react';
import { DateFormatter, getLocalTimeZone } from '@internationalized/date';
import { CalendarDays } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '../popover';
import { RangeCalendar, type DateRange } from '../range-calendar';
import { Button } from '../button';

type Props = {
  value?: DateRange | null;
  defaultValue?: DateRange | null;
  onValueChange?: (value: DateRange) => void;
  placeholder?: string;
  locale?: string;
};

export function DateRangePicker({
  value,
  defaultValue,
  onValueChange,
  placeholder = 'Pick a date range',
  locale = 'en-US',
}: Props) {
  const [inner, setInner] = React.useState<DateRange>(
    defaultValue ?? { start: undefined, end: undefined },
  );
  const current = (value !== undefined ? value : inner) ?? { start: undefined, end: undefined };
  const label = React.useMemo(() => {
    const { start, end } = current;
    if (!start) return placeholder;
    const fmt = new DateFormatter(locale, { dateStyle: 'medium' });
    const from = fmt.format(start.toDate(getLocalTimeZone()));
    return end ? `${from} – ${fmt.format(end.toDate(getLocalTimeZone()))}` : from;
  }, [current, placeholder, locale]);
  return (
    <Popover data-slot="date-range-picker">
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          data-slot="popover-trigger"
          className={cn(
            'h-control-md w-full justify-start rounded-input font-normal',
            !current.start && 'text-muted-foreground',
          )}
        >
          <CalendarDays size={15} aria-hidden="true" /> {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <RangeCalendar
          value={current}
          onValueChange={(range) => {
            if (value === undefined) setInner(range);
            onValueChange?.(range);
          }}
          locale={locale}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}
