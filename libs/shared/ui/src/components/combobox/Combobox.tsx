'use client';
// A select you type into — the design system's Combobox (reka's primitive there, an in-house
// mirror here: Radix has no combobox). Same parts and classes; closed, the server HTML is the anchor and its
// input alone, like the reka render. The input shows `displayValue(value)` until the visitor types; typing
// opens the list, filters it (unless `ignoreFilter` — the host answers the query itself) and the arrows walk
// the options with data-highlighted, Enter choosing, Escape closing.
import * as React from 'react';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { fieldVariants, type FieldSize, type FieldVariant } from '../../lib/controls';

type Value = string | undefined;

type Ctx = {
  value: Value;
  select: (v: string) => void;
  open: boolean;
  setOpen: (o: boolean) => void;
  disabled?: boolean;
  ignoreFilter?: boolean;
  search: string;
  setSearch: (s: string) => void;
  editing: boolean;
  setEditing: (e: boolean) => void;
  displayValue?: (v: Value) => string;
  setDisplayValue: (fn: ((v: Value) => string) | undefined) => void;
  listId: string;
  highlighted: string | null;
  setHighlighted: (v: string | null) => void;
  items: React.RefObject<Map<string, { label: string; disabled?: boolean }>>;
  visible: (v: string, label: string) => boolean;
};

const ComboboxContext = React.createContext<Ctx | null>(null);

function useCombobox() {
  const ctx = React.useContext(ComboboxContext);
  if (!ctx) throw new Error('Combobox parts must live under <Combobox />');
  return ctx;
}

type RootProps = Omit<React.ComponentProps<'div'>, 'onChange'> & {
  value?: string;
  onValueChange?: (value: string | undefined) => void;
  ignoreFilter?: boolean;
  disabled?: boolean;
};

export function Combobox({
  value,
  onValueChange,
  ignoreFilter,
  disabled,
  className,
  children,
  ...props
}: RootProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [editing, setEditing] = React.useState(false);
  const [highlighted, setHighlighted] = React.useState<string | null>(null);
  const displayRef = React.useRef<((v: Value) => string) | undefined>(undefined);
  const items = React.useRef(new Map<string, { label: string; disabled?: boolean }>());
  const listId = React.useId();

  const ctx = React.useMemo<Ctx>(
    () => ({
      value,
      select: (v) => {
        onValueChange?.(v);
        setEditing(false);
        setSearch('');
        setOpen(false);
      },
      open,
      setOpen,
      disabled,
      ignoreFilter,
      search,
      setSearch,
      editing,
      setEditing,
      displayValue: displayRef.current,
      setDisplayValue: (fn) => {
        displayRef.current = fn;
      },
      listId,
      highlighted,
      setHighlighted,
      items,
      visible: (v, label) =>
        ignoreFilter || search === '' || label.toLowerCase().includes(search.toLowerCase()),
    }),
    [value, onValueChange, open, disabled, ignoreFilter, search, editing, listId, highlighted],
  );

  return (
    <ComboboxContext.Provider value={ctx}>
      <div data-slot="combobox" className={cn('w-full', className)} {...props}>
        {children}
      </div>
    </ComboboxContext.Provider>
  );
}

export function ComboboxAnchor({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="combobox-anchor"
      className={cn('relative flex w-full items-center', className)}
      {...props}
    />
  );
}

type InputProps = Omit<React.ComponentProps<'input'>, 'size' | 'value' | 'onChange'> & {
  size?: FieldSize;
  variant?: FieldVariant;
  displayValue?: (value: string | undefined) => string;
  /** called with the typed query as it changes (the Vue twin's update:model-value) */
  onSearchChange?: (query: string) => void;
};

export function ComboboxInput({
  size,
  variant,
  displayValue,
  onSearchChange,
  className,
  placeholder = ' ',
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: InputProps) {
  const ctx = useCombobox();
  React.useEffect(() => {
    ctx.setDisplayValue(displayValue);
    // the latest display function wins; identity changes are the caller's business
  });
  const shown = ctx.editing ? ctx.search : (displayValue?.(ctx.value) ?? ctx.value ?? '');

  const ordered = () =>
    [...ctx.items.current.entries()]
      .filter(([v, m]) => !m.disabled && ctx.visible(v, m.label))
      .map(([v]) => v);

  return (
    <input
      data-slot="combobox-input"
      role="combobox"
      aria-expanded={ctx.open}
      aria-autocomplete="list"
      aria-controls={ctx.listId}
      aria-activedescendant={
        ctx.open && ctx.highlighted !== null ? `${ctx.listId}-${ctx.highlighted}` : undefined
      }
      autoComplete="off"
      type="text"
      disabled={ctx.disabled}
      placeholder={placeholder}
      value={shown}
      className={cn(fieldVariants({ size, variant }), 'py-1 pr-8 selection:bg-brand/20', className)}
      onChange={(e) => {
        ctx.setEditing(true);
        ctx.setSearch(e.target.value);
        ctx.setOpen(true);
        onSearchChange?.(e.target.value);
      }}
      onFocus={(e) => {
        onFocus?.(e);
      }}
      onBlur={(e) => {
        onBlur?.(e);
        // let an option's mousedown land first
        window.setTimeout(() => {
          ctx.setOpen(false);
          ctx.setEditing(false);
        }, 120);
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        const list = ordered();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!ctx.open) ctx.setOpen(true);
          if (!list.length) return;
          const at = ctx.highlighted ? list.indexOf(ctx.highlighted) : -1;
          const next =
            e.key === 'ArrowDown'
              ? list[(at + 1) % list.length]
              : list[(at - 1 + list.length) % list.length];
          ctx.setHighlighted(next);
        } else if (e.key === 'Enter') {
          if (ctx.open && ctx.highlighted !== null) {
            e.preventDefault();
            ctx.select(ctx.highlighted);
          }
        } else if (e.key === 'Escape') {
          ctx.setOpen(false);
          ctx.setEditing(false);
        }
      }}
      {...props}
    />
  );
}

export function ComboboxTrigger({ className, children, ...props }: React.ComponentProps<'button'>) {
  const ctx = useCombobox();
  return (
    <button
      type="button"
      data-slot="combobox-trigger"
      tabIndex={-1}
      aria-label="Open"
      disabled={ctx.disabled}
      className={cn('absolute right-2 inline-flex items-center', className)}
      onClick={() => ctx.setOpen(!ctx.open)}
      {...props}
    >
      {children ?? <ChevronDownIcon className="text-muted-foreground size-4 opacity-50" />}
    </button>
  );
}

export function ComboboxList({ className, children, ...props }: React.ComponentProps<'div'>) {
  const ctx = useCombobox();
  if (!ctx.open) return null;
  return (
    <div
      data-slot="combobox-list"
      id={ctx.listId}
      role="listbox"
      data-state={ctx.open ? 'open' : 'closed'}
      data-side="bottom"
      className={cn(
        'bg-popover text-popover-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 z-110 min-w-[8rem] overflow-x-hidden overflow-y-auto rounded-md border p-1 shadow-(--shadow-dropdown)',
        'absolute top-full right-0 left-0 mt-1 max-h-72',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function ComboboxEmpty({ className, ...props }: React.ComponentProps<'div'>) {
  const ctx = useCombobox();
  const anyVisible = [...ctx.items.current.entries()].some(([v, m]) => ctx.visible(v, m.label));
  if (anyVisible) return null;
  return (
    <div
      data-slot="combobox-empty"
      className={cn('py-6 text-center text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

export function ComboboxGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="combobox-group"
      role="group"
      className={cn('overflow-hidden p-1 text-foreground', className)}
      {...props}
    />
  );
}

export function ComboboxLabel({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="combobox-label"
      className={cn('text-muted-foreground px-2 py-1.5 text-xs', className)}
      {...props}
    />
  );
}

export function ComboboxSeparator({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="combobox-separator"
      role="separator"
      className={cn('bg-border pointer-events-none -mx-1 my-1 h-px', className)}
      {...props}
    />
  );
}

type ItemProps = React.ComponentProps<'div'> & {
  value: string;
  disabled?: boolean;
};

export function ComboboxItem({ value, disabled, className, children, ...props }: ItemProps) {
  const ctx = useCombobox();
  const label = typeof children === 'string' ? children : String(children ?? value);

  // register for filtering, keyboard order and the empty state
  ctx.items.current.set(value, { label, disabled });
  React.useEffect(() => {
    const map = ctx.items.current;
    return () => {
      map.delete(value);
    };
  }, [ctx.items, value]);

  if (!ctx.visible(value, label)) return null;
  const selected = ctx.value === value;
  const highlighted = ctx.highlighted === value;

  return (
    <div
      data-slot="combobox-item"
      id={`${ctx.listId}-${value}`}
      role="option"
      aria-selected={selected}
      data-state={selected ? 'checked' : 'unchecked'}
      data-highlighted={highlighted ? '' : undefined}
      {...(disabled ? { 'data-disabled': '' } : {})}
      className={cn(
        `data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground [&_svg:not([class*='text-'])]:text-muted-foreground relative flex w-full cursor-pointer items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`,
        className,
      )}
      onMouseDown={(e) => {
        // before the input's blur
        e.preventDefault();
        if (!disabled) ctx.select(value);
      }}
      onMouseMove={() => {
        if (!disabled && ctx.highlighted !== value) ctx.setHighlighted(value);
      }}
      {...props}
    >
      {children}
      <span className="absolute right-2 flex size-3.5 items-center justify-center">
        {selected ? <CheckIcon className="size-4" /> : null}
      </span>
    </div>
  );
}
