'use client';
// Content tabs — the design system's Tabs, mirroring reka's markup rather than Radix's (the parity
// gaps: no aria-controls in the server HTML — reka only writes it once the content registers on the client —,
// data-active="" on the active trigger, reka's collection marker, dir written on root and list). Automatic
// activation and roving arrows, like reka's defaults. The inactive panel is not rendered (reka unmounts it).
import * as React from 'react';
import { cn } from '../../lib/utils';
import { TABS_TRIGGER } from './tabs-classes.constants';

type Ctx = {
  mounted: boolean;
  value: string | undefined;
  setValue: (v: string) => void;
  baseId: string;
  dir: 'ltr' | 'rtl';
  orientation: 'horizontal' | 'vertical';
  contents: Set<string>;
  registerContent: (v: string) => void;
};
const TabsContext = React.createContext<Ctx | null>(null);
const useTabs = () => {
  const ctx = React.useContext(TabsContext);
  if (!ctx) throw new Error('Tabs parts live inside <Tabs>');
  return ctx;
};
const triggerId = (baseId: string, v: string) => `${baseId}-trigger-${v}`;
const contentId = (baseId: string, v: string) => `${baseId}-content-${v}`;

type RootProps = React.ComponentProps<'div'> & {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  dir?: 'ltr' | 'rtl';
  orientation?: 'horizontal' | 'vertical';
};

export function Tabs({
  value,
  defaultValue,
  onValueChange,
  dir = 'ltr',
  orientation = 'horizontal',
  className,
  ...props
}: RootProps) {
  const [inner, setInner] = React.useState(defaultValue);
  const current = value ?? inner;
  const baseId = React.useId();
  // reka installs the roving tabindex only after mount: the list is no stop in the server HTML, the active trigger is
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const [contents] = React.useState(() => new Set<string>());
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  const ctx = React.useMemo<Ctx>(
    () => ({
      mounted,
      value: current,
      setValue: (v) => {
        if (value === undefined) setInner(v);
        onValueChange?.(v);
      },
      baseId,
      dir,
      orientation,
      contents,
      registerContent: (v) => {
        if (!contents.has(v)) {
          contents.add(v);
          bump();
        }
      },
    }),
    [mounted, current, value, onValueChange, baseId, dir, orientation, contents],
  );
  return (
    <TabsContext.Provider value={ctx}>
      <div
        data-slot="tabs"
        dir={dir}
        data-orientation={orientation}
        className={cn('flex flex-col gap-2', className)}
        {...props}
      />
    </TabsContext.Provider>
  );
}

export function TabsList({ className, onKeyDown, ...props }: React.ComponentProps<'div'>) {
  const ctx = useTabs();
  const ref = React.useRef<HTMLDivElement | null>(null);
  const move = (delta: number | 'start' | 'end') => {
    const items = [
      ...(ref.current?.querySelectorAll<HTMLElement>(
        '[data-reka-collection-item]:not([data-disabled])',
      ) ?? []),
    ];
    if (!items.length) return;
    const at = items.findIndex((el) => el === document.activeElement);
    let next: number;
    if (delta === 'start') next = 0;
    else if (delta === 'end') next = items.length - 1;
    else next = (at + delta + items.length) % items.length;
    items[next]?.focus();
    items[next]?.click();
  };
  return (
    <div
      ref={ref}
      role="tablist"
      data-slot="tabs-list"
      dir={ctx.dir}
      aria-orientation={ctx.orientation}
      data-orientation={ctx.orientation}
      tabIndex={ctx.mounted ? 0 : -1}
      style={{ outline: 'none' }}
      className={cn(
        'bg-muted text-muted-foreground inline-flex h-9 w-fit items-center justify-center rounded-lg p-0.75',
        className,
      )}
      onKeyDown={(e) => {
        const horizontal = ctx.orientation === 'horizontal';
        const prevKey = horizontal ? (ctx.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft') : 'ArrowUp';
        const nextKey = horizontal ? (ctx.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight') : 'ArrowDown';
        const target =
          e.key === prevKey
            ? -1
            : e.key === nextKey
              ? 1
              : e.key === 'Home'
                ? 'start'
                : e.key === 'End'
                  ? 'end'
                  : null;
        if (target !== null) {
          e.preventDefault();
          move(target);
        }
        onKeyDown?.(e);
      }}
      {...props}
    />
  );
}

type TriggerProps = React.ComponentProps<'button'> & { value: string };

export function TabsTrigger({ value, disabled, className, onClick, ...props }: TriggerProps) {
  const ctx = useTabs();
  const selected = ctx.value === value;
  const hasContent = ctx.contents.has(value);
  return (
    <button
      type="button"
      role="tab"
      id={triggerId(ctx.baseId, value)}
      data-slot="tabs-trigger"
      aria-selected={selected ? 'true' : 'false'}
      aria-controls={hasContent ? contentId(ctx.baseId, value) : undefined}
      data-state={selected ? 'active' : 'inactive'}
      data-active={selected ? '' : undefined}
      data-disabled={disabled ? '' : undefined}
      data-orientation={ctx.orientation}
      data-reka-collection-item=""
      // the active trigger is the keyboard stop from the server HTML on (reka has none before mount; the Vue twin adds it)
      tabIndex={selected ? 0 : -1}
      disabled={disabled}
      className={cn(
        TABS_TRIGGER.vars,
        `text-(--tabs-fg) data-[state=active]:bg-(--tabs-active-bg) data-[state=active]:text-(--tabs-active-fg) data-[state=active]:border-(--tabs-active-border) inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap cursor-pointer transition-[color,box-shadow] focus-ring disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-(--shadow-control) [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
        className,
      )}
      onClick={(e) => {
        ctx.setValue(value);
        onClick?.(e);
      }}
      {...props}
    />
  );
}

type ContentProps = React.ComponentProps<'div'> & {
  value: string;
  /** keeps the inactive panel mounted and hidden, its words in the server render */
  forceMount?: boolean;
};

export function TabsContent({ value, forceMount, className, ...props }: ContentProps) {
  const ctx = useTabs();
  React.useEffect(() => {
    ctx.registerContent(value);
    // registered once; reka keeps the id for the trigger's aria-controls
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const selected = ctx.value === value;
  // like reka: without forceMount the inactive panel unmounts; with it, it stays in the HTML (its words are in the
  // server render) carrying data-state="inactive", hidden by its class
  if (!selected && !forceMount) return null;
  return (
    <div
      role="tabpanel"
      id={contentId(ctx.baseId, value)}
      aria-labelledby={triggerId(ctx.baseId, value)}
      data-slot="tabs-content"
      data-state={selected ? 'active' : 'inactive'}
      data-orientation={ctx.orientation}
      tabIndex={0}
      style={selected ? { animationDuration: '0s' } : undefined}
      className={cn('flex-1 outline-none data-[state=inactive]:hidden', className)}
      {...props}
    />
  );
}
