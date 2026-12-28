'use client';
// The date grid — the design system's Calendar. Radix has no calendar, so this is an
// in-house mirror of the measured reka render (CalendarRoot + subparts): same aria, same bare data-*
// markers (`data-reka-calendar-cell-trigger`), same attribute order on the cell trigger, the sr-only
// month heading at the END of the root (RangeCalendar renders it at the start), and the same month
// math through @internationalized/date. The `layout` prop swaps the heading for native selects exactly
// as Calendar.vue composes NativeSelect.
import * as React from 'react';
import type { DateValue } from '@internationalized/date';
import {
  DateFormatter,
  getLocalTimeZone,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  today,
} from '@internationalized/date';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  dayLabel,
  monthHeading,
  monthRows,
  monthsOfYear,
  toNativeDate,
  weekDays,
  yearRangeOf,
} from '../../lib/date';
import { buttonVariants } from '../button';
import { NativeSelect, NativeSelectOption } from '../native-select';
import type { LayoutTypes } from '.';

// reka's VisuallyHidden inline style, verbatim from the measured Vue SSR HTML.
export const srOnlyStyle: React.CSSProperties = {
  border: '0px',
  clip: 'rect(0px, 0px, 0px, 0px)',
  clipPath: 'inset(50%)',
  height: '1px',
  margin: '-1px',
  overflow: 'hidden',
  padding: '0px',
  position: 'absolute',
  whiteSpace: 'nowrap',
  width: '1px',
};

type Ctx = {
  locale: string;
  month: DateValue;
  value: DateValue | null;
  focusedDate: DateValue | null;
  heading: string;
  disabled?: boolean;
  isDateDisabled: (date: DateValue) => boolean;
  select: (date: DateValue) => void;
  page: (months: number) => void;
};

const CalendarContext = React.createContext<Ctx | null>(null);
function useCalendar(component: string): Ctx {
  const ctx = React.useContext(CalendarContext);
  if (!ctx) throw new Error(`${component} must sit inside a Calendar`);
  return ctx;
}

type RootProps = Omit<React.ComponentProps<'div'>, 'defaultValue' | 'onChange'> & {
  value?: DateValue | null;
  defaultValue?: DateValue | null;
  onValueChange?: (value: DateValue) => void;
  /** The displayed month (controlled); pair with onPlaceholderChange or paging stalls. */
  placeholder?: DateValue;
  defaultPlaceholder?: DateValue;
  onPlaceholderChange?: (placeholder: DateValue) => void;
  locale?: string;
  minValue?: DateValue;
  maxValue?: DateValue;
  disabled?: boolean;
  /** Accepted for API parity with the Vue component; focus stays with the roving tabindex. */
  initialFocus?: boolean;
  layout?: LayoutTypes;
  yearRange?: DateValue[];
  calendarLabel?: string;
};

export function Calendar({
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
  layout,
  yearRange,
  calendarLabel = 'Event Date',
  className,
  children,
  ...props
}: RootProps) {
  const [innerValue, setInnerValue] = React.useState<DateValue | null>(defaultValue ?? null);
  const current = value !== undefined ? value : innerValue;
  const [innerPlaceholder, setInnerPlaceholder] = React.useState<DateValue>(
    () => defaultPlaceholder ?? current ?? today(getLocalTimeZone()),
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
      if (value === undefined) setInnerValue(date);
      setFocused(date);
      if (!isSameMonth(date, month)) setPlaceholder(startOfMonth(date));
      onValueChange?.(date);
    },
    [isDateDisabled, value, month, setPlaceholder, onValueChange],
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
      value: current,
      focusedDate: focused ?? current ?? month,
      heading,
      disabled,
      isDateDisabled,
      select,
      page,
    }),
    [locale, month, current, focused, heading, disabled, isDateDisabled, select, page],
  );

  const rows = monthRows(month, locale);
  const days = weekDays(rows[0], locale);
  // Like Calendar.vue, the year list hangs off the placeholder prop (or today), not the paged state.
  const yearBase = placeholder ?? defaultPlaceholder ?? today(getLocalTimeZone());
  const years =
    yearRange ??
    yearRangeOf(minValue ?? yearBase.cycle('year', -100), maxValue ?? yearBase.cycle('year', 10));
  const shortMonth = (d: DateValue) =>
    new DateFormatter(locale, { month: 'short' }).format(toNativeDate(d));
  const numericYear = (d: DateValue) =>
    new DateFormatter(locale, { year: 'numeric' }).format(toNativeDate(d));

  const monthSelect = (
    <div className="**:data-[slot=native-select-icon]:right-1">
      <div className="relative">
        <div className="absolute inset-0 flex h-full items-center text-sm pl-2 pointer-events-none">
          {shortMonth(month)}
        </div>
        <NativeSelect
          size="sm"
          className="[&>select]:text-xs [&>select]:pr-6 [&>select]:pl-2 [&>select]:text-transparent"
          value={month.month}
          onChange={(e) => setPlaceholder(month.set({ month: Number(e.target.value) }))}
        >
          {monthsOfYear(month).map((m) => (
            <NativeSelectOption key={m.toString()} value={m.month}>
              {shortMonth(m)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </div>
  );

  const yearSelect = (
    <div className="**:data-[slot=native-select-icon]:right-1">
      <div className="relative">
        <div className="absolute inset-0 flex h-full items-center text-sm pl-2 pointer-events-none">
          {numericYear(month)}
        </div>
        <NativeSelect
          size="sm"
          className="[&>select]:text-xs [&>select]:pr-6 [&>select]:pl-2 [&>select]:text-transparent"
          value={month.year}
          onChange={(e) => setPlaceholder(month.set({ year: Number(e.target.value) }))}
        >
          {years.map((y) => (
            <NativeSelectOption key={y.toString()} value={y.year}>
              {numericYear(y)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </div>
  );

  return (
    <CalendarContext.Provider value={ctx}>
      <div
        aria-label={`${calendarLabel}, ${heading}`}
        dir="ltr"
        data-slot="calendar"
        className={cn('p-3', className)}
        {...props}
      >
        <CalendarHeader className="pt-0">
          {layout === 'month-and-year' ? (
            <div className="flex items-center justify-center gap-1">
              {monthSelect}
              {yearSelect}
            </div>
          ) : layout === 'month-only' ? (
            <div className="flex items-center justify-center gap-1">
              {monthSelect}
              {numericYear(month)}
            </div>
          ) : layout === 'year-only' ? (
            <div className="flex items-center justify-center gap-1">
              {shortMonth(month)}
              {yearSelect}
            </div>
          ) : (
            <CalendarHeading />
          )}

          <nav className="pointer-events-none flex items-center gap-1 absolute top-0 inset-x-0 justify-between">
            <CalendarPrevButton />
            <CalendarNextButton />
          </nav>
        </CalendarHeader>

        <div className="flex flex-col gap-y-4 mt-4 sm:flex-row sm:gap-x-4 sm:gap-y-0">
          <CalendarGrid>
            <CalendarGridHead>
              <CalendarGridRow>
                {days.map((day, i) => (
                  <CalendarHeadCell key={i}>{day}</CalendarHeadCell>
                ))}
              </CalendarGridRow>
            </CalendarGridHead>
            <CalendarGridBody>
              {rows.map((weekDates, index) => (
                <CalendarGridRow key={`weekDate-${index}`} className="mt-2 w-full">
                  {weekDates.map((weekDate) => (
                    <CalendarCell key={weekDate.toString()} date={weekDate}>
                      <CalendarCellTrigger day={weekDate} month={month} />
                    </CalendarCell>
                  ))}
                </CalendarGridRow>
              ))}
            </CalendarGridBody>
          </CalendarGrid>
        </div>
        {children}
        <div style={srOnlyStyle}>
          <div role="heading" aria-level={2}>{`${calendarLabel}, ${heading}`}</div>
        </div>
      </div>
    </CalendarContext.Provider>
  );
}

export function CalendarHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="calendar-header"
      className={cn('flex justify-center pt-1 relative items-center w-full px-8', className)}
      {...props}
    />
  );
}

type HeadingProps = Omit<React.ComponentProps<'div'>, 'children'> & {
  children?: React.ReactNode | ((headingValue: string) => React.ReactNode);
};

export function CalendarHeading({ className, children, ...props }: HeadingProps) {
  const ctx = useCalendar('CalendarHeading');
  return (
    <div data-slot="calendar-heading" className={cn('text-sm font-medium', className)} {...props}>
      {typeof children === 'function' ? children(ctx.heading) : (children ?? ctx.heading)}
    </div>
  );
}

export function CalendarPrevButton({
  className,
  children,
  onClick,
  ...props
}: React.ComponentProps<'button'>) {
  const ctx = useCalendar('CalendarPrevButton');
  return (
    <button
      aria-label="Previous page"
      type="button"
      data-slot="calendar-prev-button"
      className={cn(
        buttonVariants({ variant: 'outline' }),
        'pointer-events-auto size-7 bg-transparent p-0 opacity-50 hover:opacity-100',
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

export function CalendarNextButton({
  className,
  children,
  onClick,
  ...props
}: React.ComponentProps<'button'>) {
  const ctx = useCalendar('CalendarNextButton');
  return (
    <button
      aria-label="Next page"
      type="button"
      data-slot="calendar-next-button"
      className={cn(
        buttonVariants({ variant: 'outline' }),
        'pointer-events-auto size-7 bg-transparent p-0 opacity-50 hover:opacity-100',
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

export function CalendarGrid({ className, ...props }: React.ComponentProps<'table'>) {
  return (
    <table
      tabIndex={-1}
      role="application"
      data-slot="calendar-grid"
      className={cn('w-full border-collapse space-x-1', className)}
      {...props}
    />
  );
}

export function CalendarGridHead({ className, ...props }: React.ComponentProps<'thead'>) {
  // the measured Vue render carries class="" here — kept for byte parity
  return (
    <thead
      aria-hidden="true"
      data-slot="calendar-grid-head"
      className={className ?? ''}
      {...props}
    />
  );
}

export function CalendarGridBody(props: React.ComponentProps<'tbody'>) {
  return <tbody data-slot="calendar-grid-body" {...props} />;
}

export function CalendarGridRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return <tr data-slot="calendar-grid-row" className={cn('flex', className)} {...props} />;
}

export function CalendarHeadCell({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="calendar-head-cell"
      className={cn(
        'text-muted-foreground rounded-control flex-1 font-normal text-[0.8rem]',
        className,
      )}
      {...props}
    />
  );
}

type CellProps = React.ComponentProps<'td'> & { date: DateValue };

export function CalendarCell({ date, className, ...props }: CellProps) {
  const ctx = useCalendar('CalendarCell');
  const selected = Boolean(ctx.value && isSameDay(date, ctx.value));
  return (
    <td
      role="gridcell"
      {...(selected ? { 'aria-selected': 'true' } : {})}
      aria-disabled={ctx.isDateDisabled(date) ? 'true' : 'false'}
      data-slot="calendar-cell"
      className={cn(
        'relative p-0 text-center text-sm focus-within:relative focus-within:z-20 flex-1 [&:has([data-selected])]:rounded-control [&:has([data-selected])]:bg-accent',
        className,
      )}
      {...props}
    />
  );
}

type CellTriggerProps = React.ComponentProps<'button'> & { day: DateValue; month: DateValue };

export function CalendarCellTrigger({
  day,
  month,
  className,
  children,
  onClick,
  ...props
}: CellTriggerProps) {
  const ctx = useCalendar('CalendarCellTrigger');
  const outside = !isSameMonth(day, month);
  const selected = Boolean(ctx.value && isSameDay(day, ctx.value));
  const isDisabled = ctx.isDateDisabled(day);
  const focused = !outside && Boolean(ctx.focusedDate && isSameDay(day, ctx.focusedDate));
  return (
    <button
      role="button"
      aria-label={dayLabel(day, ctx.locale)}
      data-reka-calendar-cell-trigger=""
      {...(selected ? { 'data-selected': 'true' } : {})}
      data-value={day.toString()}
      {...(outside ? { 'data-outside-view': '', 'data-outside-visible-view': '' } : {})}
      {...(isToday(day, getLocalTimeZone()) ? { 'data-today': '' } : {})}
      {...(focused ? { 'data-focused': '' } : {})}
      {...(isDisabled ? { 'data-disabled': '' } : {})}
      {...(outside ? {} : { tabIndex: focused ? 0 : -1 })}
      data-slot="calendar-cell-trigger"
      className={cn(
        buttonVariants({ variant: 'ghost' }),
        'size-control-sm p-0 font-normal aria-selected:opacity-100 data-[disabled]:cursor-default data-[unavailable]:cursor-default',
        '[&[data-today]:not([data-selected])]:bg-accent [&[data-today]:not([data-selected])]:text-accent-foreground',
        // Selected
        'data-[selected]:bg-primary data-[selected]:text-primary-foreground data-[selected]:opacity-100 [&[data-selected]:hover]:bg-primary data-[selected]:hover:text-primary-foreground data-[selected]:focus:bg-primary data-[selected]:focus:text-primary-foreground',
        // Disabled
        'data-[disabled]:text-muted-foreground data-[disabled]:opacity-50',
        // Unavailable
        'data-[unavailable]:text-destructive-foreground data-[unavailable]:line-through',
        // Outside months
        'data-[outside-view]:text-muted-foreground',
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
