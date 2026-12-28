'use client';
// The span-of-days grid — the design system's RangeCalendar. Like Calendar, an in-house
// mirror of the measured reka render: the sr-only heading sits at the START of the root here, the nav
// buttons live absolute inside a plain flex div, every day of [start, end] carries aria-pressed +
// data-selected, the bounds data-selection-start/-end, and the server's roving tabindex rests on the
// selection start. First click sets the start (clearing the end), the second sets the end (swapped if
// it lands before the start).
import * as React from 'react';
import type { DateValue } from '@internationalized/date';
import {
  getLocalTimeZone,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  today,
} from '@internationalized/date';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { dayLabel, monthHeading, monthRows, weekDays } from '../../lib/date';
import { buttonVariants } from '../button';
import { srOnlyStyle } from '../calendar/Calendar';

export type DateRange = { start: DateValue | undefined; end: DateValue | undefined };

type Ctx = {
  locale: string;
  month: DateValue;
  range: DateRange;
  focusedDate: DateValue | null;
  heading: string;
  disabled?: boolean;
  isDateDisabled: (date: DateValue) => boolean;
  select: (date: DateValue) => void;
  page: (months: number) => void;
};

const RangeCalendarContext = React.createContext<Ctx | null>(null);
function useRangeCalendar(component: string): Ctx {
  const ctx = React.useContext(RangeCalendarContext);
  if (!ctx) throw new Error(`${component} must sit inside a RangeCalendar`);
  return ctx;
}

type RootProps = Omit<React.ComponentProps<'div'>, 'defaultValue' | 'onChange'> & {
  value?: DateRange | null;
  defaultValue?: DateRange | null;
  onValueChange?: (value: DateRange) => void;
  placeholder?: DateValue;
  defaultPlaceholder?: DateValue;
  onPlaceholderChange?: (placeholder: DateValue) => void;
  locale?: string;
  minValue?: DateValue;
  maxValue?: DateValue;
  disabled?: boolean;
  /** Accepted for API parity with the Vue component; focus stays with the roving tabindex. */
  initialFocus?: boolean;
  calendarLabel?: string;
};

export function RangeCalendar({
  value,
  defaultValue,
  onValueChange,
  placeholder,
  defaultPlaceholder,
  onPlaceholderChange,
  locale = 'en',
  minValue,
  maxValue,
  disabled,
  initialFocus: _initialFocus,
  calendarLabel = 'Event Date',
  className,
  children,
  ...props
}: RootProps) {
  const [innerValue, setInnerValue] = React.useState<DateRange>(
    defaultValue ?? { start: undefined, end: undefined },
  );
  const range = (value !== undefined ? value : innerValue) ?? { start: undefined, end: undefined };
  const [innerPlaceholder, setInnerPlaceholder] = React.useState<DateValue>(
    () => defaultPlaceholder ?? range.start ?? today(getLocalTimeZone()),
  );
  const month = placeholder ?? innerPlaceholder;
  const [focused, setFocused] = React.useState<DateValue | null>(null);

  const setPlaceholder = React.useCallback(
    (next: DateValue) => {
      setInnerPlaceholder(next);
      onPlaceholderChange?.(next);
    },
    [onPlaceholderChange],
  );

  const isDateDisabled = React.useCallback(
    (date: DateValue) =>
      Boolean(disabled) ||
      Boolean(minValue && date.compare(minValue) < 0) ||
      Boolean(maxValue && date.compare(maxValue) > 0),
    [disabled, minValue, maxValue],
  );

  const select = React.useCallback(
    (date: DateValue) => {
      if (isDateDisabled(date)) return;
      let next: DateRange;
      if (!range.start || range.end) {
        // first click of a pick: a fresh start, the end cleared
        next = { start: date, end: undefined };
      } else {
        // second click closes the span, swapped when it lands before the start
        next =
          date.compare(range.start) < 0
            ? { start: date, end: range.start }
            : { start: range.start, end: date };
      }
      if (value === undefined) setInnerValue(next);
      setFocused(date);
      if (!isSameMonth(date, month)) setPlaceholder(startOfMonth(date));
      onValueChange?.(next);
    },
    [isDateDisabled, range, value, month, setPlaceholder, onValueChange],
  );

  const page = React.useCallback(
    (months: number) => setPlaceholder(month.add({ months })),
    [month, setPlaceholder],
  );

  const heading = monthHeading(month, locale);
  const ctx = React.useMemo<Ctx>(
    () => ({
      locale,
      month,
      range,
      focusedDate: focused ?? range.start ?? month,
      heading,
      disabled,
      isDateDisabled,
      select,
      page,
    }),
    [locale, month, range, focused, heading, disabled, isDateDisabled, select, page],
  );

  const rows = monthRows(month, locale);
  const days = weekDays(rows[0], locale);

  return (
    <RangeCalendarContext.Provider value={ctx}>
      <div
        aria-label={`${calendarLabel}, ${heading}`}
        dir="ltr"
        data-slot="range-calendar"
        className={cn('p-3', className)}
        {...props}
      >
        <div style={srOnlyStyle}>
          <div role="heading" aria-level={2}>{`${calendarLabel}, ${heading}`}</div>
        </div>
        <RangeCalendarHeader>
          <RangeCalendarHeading />

          <div className="flex items-center gap-1">
            <RangeCalendarPrevButton />
            <RangeCalendarNextButton />
          </div>
        </RangeCalendarHeader>

        <div className="flex flex-col gap-y-4 mt-4 sm:flex-row sm:gap-x-4 sm:gap-y-0">
          <RangeCalendarGrid>
            <RangeCalendarGridHead>
              <RangeCalendarGridRow>
                {days.map((day, i) => (
                  <RangeCalendarHeadCell key={i}>{day}</RangeCalendarHeadCell>
                ))}
              </RangeCalendarGridRow>
            </RangeCalendarGridHead>
            <RangeCalendarGridBody>
              {rows.map((weekDates, index) => (
                <RangeCalendarGridRow key={`weekDate-${index}`} className="mt-2 w-full">
                  {weekDates.map((weekDate) => (
                    <RangeCalendarCell key={weekDate.toString()} date={weekDate}>
                      <RangeCalendarCellTrigger day={weekDate} month={month} />
                    </RangeCalendarCell>
                  ))}
                </RangeCalendarGridRow>
              ))}
            </RangeCalendarGridBody>
          </RangeCalendarGrid>
        </div>
        {children}
      </div>
    </RangeCalendarContext.Provider>
  );
}

export function RangeCalendarHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="range-calendar-header"
      className={cn('flex justify-center pt-1 relative items-center w-full', className)}
      {...props}
    />
  );
}

type HeadingProps = Omit<React.ComponentProps<'div'>, 'children'> & {
  children?: React.ReactNode | ((headingValue: string) => React.ReactNode);
};

export function RangeCalendarHeading({ className, children, ...props }: HeadingProps) {
  const ctx = useRangeCalendar('RangeCalendarHeading');
  return (
    <div
      data-slot="range-calendar-heading"
      className={cn('text-sm font-medium', className)}
      {...props}
    >
      {typeof children === 'function' ? children(ctx.heading) : (children ?? ctx.heading)}
    </div>
  );
}

export function RangeCalendarPrevButton({
  className,
  children,
  onClick,
  ...props
}: React.ComponentProps<'button'>) {
  const ctx = useRangeCalendar('RangeCalendarPrevButton');
  return (
    <button
      aria-label="Previous page"
      type="button"
      data-slot="range-calendar-prev-button"
      className={cn(
        buttonVariants({ variant: 'outline' }),
        'absolute left-1',
        'size-7 bg-transparent p-0 opacity-50 hover:opacity-100',
        className,
      )}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) ctx.page(-1);
      }}
      {...props}
    >
      {children ?? <ChevronLeft className="size-4" />}
    </button>
  );
}

export function RangeCalendarNextButton({
  className,
  children,
  onClick,
  ...props
}: React.ComponentProps<'button'>) {
  const ctx = useRangeCalendar('RangeCalendarNextButton');
  return (
    <button
      aria-label="Next page"
      type="button"
      data-slot="range-calendar-next-button"
      className={cn(
        buttonVariants({ variant: 'outline' }),
        'absolute right-1',
        'size-7 bg-transparent p-0 opacity-50 hover:opacity-100',
        className,
      )}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) ctx.page(1);
      }}
      {...props}
    >
      {children ?? <ChevronRight className="size-4" />}
    </button>
  );
}

export function RangeCalendarGrid({ className, ...props }: React.ComponentProps<'table'>) {
  return (
    <table
      tabIndex={-1}
      role="application"
      data-slot="range-calendar-grid"
      className={cn('w-full border-collapse space-x-1', className)}
      {...props}
    />
  );
}

export function RangeCalendarGridHead(props: React.ComponentProps<'thead'>) {
  return <thead aria-hidden="true" data-slot="range-calendar-grid-head" {...props} />;
}

export function RangeCalendarGridBody(props: React.ComponentProps<'tbody'>) {
  return <tbody data-slot="range-calendar-grid-body" {...props} />;
}

export function RangeCalendarGridRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return <tr data-slot="range-calendar-grid-row" className={cn('flex', className)} {...props} />;
}

export function RangeCalendarHeadCell({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="range-calendar-head-cell"
      className={cn(
        'w-control-sm rounded-control text-[0.8rem] font-normal text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

function inRange(date: DateValue, range: DateRange): boolean {
  return Boolean(
    range.start && range.end && date.compare(range.start) >= 0 && date.compare(range.end) <= 0,
  );
}

type CellProps = React.ComponentProps<'td'> & { date: DateValue };

export function RangeCalendarCell({ date, className, ...props }: CellProps) {
  const ctx = useRangeCalendar('RangeCalendarCell');
  const selected =
    inRange(date, ctx.range) || Boolean(ctx.range.start && isSameDay(date, ctx.range.start));
  return (
    <td
      role="gridcell"
      {...(selected ? { 'aria-selected': 'true' } : {})}
      aria-disabled={ctx.isDateDisabled(date) ? 'true' : 'false'}
      data-slot="range-calendar-cell"
      className={cn(
        'relative p-0 text-center text-sm focus-within:relative focus-within:z-20 [&:has([data-selected])]:bg-accent first:[&:has([data-selected])]:rounded-l-md last:[&:has([data-selected])]:rounded-r-md [&:has([data-selected][data-selection-end])]:rounded-r-md [&:has([data-selected][data-selection-start])]:rounded-l-md',
        className,
      )}
      {...props}
    />
  );
}

type CellTriggerProps = React.ComponentProps<'button'> & { day: DateValue; month: DateValue };

export function RangeCalendarCellTrigger({
  day,
  month,
  className,
  children,
  onClick,
  ...props
}: CellTriggerProps) {
  const ctx = useRangeCalendar('RangeCalendarCellTrigger');
  const outside = !isSameMonth(day, month);
  const isStart = Boolean(ctx.range.start && isSameDay(day, ctx.range.start));
  const isEnd = Boolean(ctx.range.end && isSameDay(day, ctx.range.end));
  const selected = isStart || isEnd || inRange(day, ctx.range);
  const isDisabled = ctx.isDateDisabled(day);
  const focused = !outside && Boolean(ctx.focusedDate && isSameDay(day, ctx.focusedDate));
  return (
    <button
      role="button"
      aria-label={dayLabel(day, ctx.locale)}
      data-reka-calendar-cell-trigger=""
      {...(selected ? { 'aria-pressed': 'true' } : {})}
      {...(isStart ? { 'data-selection-start': 'true' } : {})}
      {...(isEnd ? { 'data-selection-end': 'true' } : {})}
      {...(selected ? { 'data-selected': 'true' } : {})}
      {...(outside ? { 'data-outside-visible-view': '' } : {})}
      data-value={day.toString()}
      {...(outside ? { 'data-outside-view': '' } : {})}
      {...(isToday(day, getLocalTimeZone()) ? { 'data-today': '' } : {})}
      {...(focused ? { 'data-focused': '' } : {})}
      {...(isDisabled ? { 'data-disabled': '' } : {})}
      {...(outside ? {} : { tabIndex: focused ? 0 : -1 })}
      data-slot="range-calendar-trigger"
      className={cn(
        buttonVariants({ variant: 'ghost' }),
        'size-control-sm p-0 font-normal data-[selected]:opacity-100',
        '[&[data-today]:not([data-selected])]:bg-accent [&[data-today]:not([data-selected])]:text-accent-foreground',
        // Selection Start
        'data-[selection-start]:bg-primary data-[selection-start]:text-primary-foreground [&[data-selection-start]:hover]:bg-primary data-[selection-start]:hover:text-primary-foreground data-[selection-start]:focus:bg-primary data-[selection-start]:focus:text-primary-foreground',
        // Selection End
        'data-[selection-end]:bg-primary data-[selection-end]:text-primary-foreground [&[data-selection-end]:hover]:bg-primary data-[selection-end]:hover:text-primary-foreground data-[selection-end]:focus:bg-primary data-[selection-end]:focus:text-primary-foreground',
        // Outside months
        'data-[outside-view]:text-muted-foreground',
        // Disabled
        'data-[disabled]:text-muted-foreground data-[disabled]:opacity-50',
        // Unavailable
        'data-[unavailable]:text-destructive-foreground data-[unavailable]:line-through',
        className,
      )}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) ctx.select(day);
      }}
      {...props}
    >
      {children ?? day.day}
    </button>
  );
}
