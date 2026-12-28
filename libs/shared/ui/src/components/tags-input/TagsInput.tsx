'use client';
// Tags typed one by one in a field — the design system's TagsInput (reka's primitive there,
// an in-house mirror here). Enter adds what is typed, Backspace on an empty input removes the last tag,
// each tag carries its delete cross, Clear empties everything. With `name`, hidden inputs carry the tags
// so a form submits them like the select it replaces.
import * as React from 'react';
import { XIcon } from 'lucide-react';
import { cn } from '../../lib/utils';

type Ctx = {
  value: string[];
  add: (tag: string) => void;
  remove: (tag: string) => void;
  clear: () => void;
  disabled?: boolean;
};

const TagsInputContext = React.createContext<Ctx | null>(null);
const ItemContext = React.createContext<string | null>(null);

function useTags() {
  const ctx = React.useContext(TagsInputContext);
  if (!ctx) throw new Error('TagsInput parts must live under <TagsInput />');
  return ctx;
}

type RootProps = Omit<React.ComponentProps<'div'>, 'onChange'> & {
  value?: string[];
  onValueChange?: (value: string[]) => void;
  max?: number;
  duplicate?: boolean;
  disabled?: boolean;
  name?: string;
  required?: boolean;
};

export function TagsInput({
  value = [],
  onValueChange,
  max,
  duplicate = false,
  disabled,
  name,
  required,
  className,
  children,
  ...props
}: RootProps) {
  const ctx = React.useMemo<Ctx>(
    () => ({
      value,
      add: (tag) => {
        const t = tag.trim();
        if (!t || (max !== undefined && value.length >= max) || (!duplicate && value.includes(t)))
          return;
        onValueChange?.([...value, t]);
      },
      remove: (tag) => onValueChange?.(value.filter((v) => v !== tag)),
      clear: () => onValueChange?.([]),
      disabled,
    }),
    [value, onValueChange, max, duplicate, disabled],
  );
  return (
    <TagsInputContext.Provider value={ctx}>
      <div
        data-slot="tags-input"
        {...(disabled ? { 'data-disabled': '' } : {})}
        className={cn(
          'flex w-full min-w-0 flex-wrap items-center gap-1.5 border-solid bg-[var(--field-bg,var(--background))] [box-shadow:var(--field-shadow,var(--shadow-xs))] border-[length:var(--field-border-width,1px)] border-[color:var(--field-border-color,var(--input))] rounded-[var(--field-radius,var(--radius-button))] px-[var(--field-px,--spacing(3))] py-1.5 min-h-control-md font-sans text-sm text-foreground transition-[border-color,box-shadow] focus-within:border-[color:var(--field-focus-border,var(--ring))] focus-within:[box-shadow:0_0_0_var(--field-ring,3px)_color-mix(in_oklab,var(--ring)_50%,transparent)] has-data-[disabled]:pointer-events-none has-data-[disabled]:opacity-50 aria-invalid:border-destructive-border aria-invalid:[box-shadow:0_0_0_4px_color-mix(in_srgb,var(--destructive)_8%,transparent)]',
          className,
        )}
        {...props}
      >
        {children}
        {name
          ? value.map((tag) => (
              <input
                key={tag}
                type="hidden"
                name={name}
                value={tag}
                required={required && value.length === 0}
              />
            ))
          : null}
      </div>
    </TagsInputContext.Provider>
  );
}

export function TagsInputInput({ className, onKeyDown, ...props }: React.ComponentProps<'input'>) {
  const ctx = useTags();
  return (
    <input
      data-slot="tags-input-input"
      type="text"
      autoComplete="off"
      disabled={ctx.disabled}
      className={cn(
        'min-w-16 flex-1 bg-transparent px-0.5 py-0.5 text-foreground placeholder:text-faint outline-none',
        className,
      )}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        const el = e.currentTarget;
        if (e.key === 'Enter' && el.value.trim()) {
          e.preventDefault();
          ctx.add(el.value);
          el.value = '';
        } else if (e.key === 'Backspace' && el.value === '' && ctx.value.length) {
          ctx.remove(ctx.value[ctx.value.length - 1]);
        }
      }}
      {...props}
    />
  );
}

export function TagsInputItem({
  value,
  className,
  children,
  ...props
}: React.ComponentProps<'span'> & { value: string }) {
  return (
    <ItemContext.Provider value={value}>
      <span
        data-slot="tags-input-item"
        className={cn(
          'inline-flex items-center gap-1 rounded-sm bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground data-[state=active]:ring-2 data-[state=active]:ring-(--brand-ring)',
          className,
        )}
        {...props}
      >
        {children}
      </span>
    </ItemContext.Provider>
  );
}

export function TagsInputItemText({ className, children, ...props }: React.ComponentProps<'span'>) {
  const value = React.useContext(ItemContext);
  return (
    <span
      data-slot="tags-input-item-text"
      className={cn('whitespace-nowrap', className)}
      {...props}
    >
      {children ?? value}
    </span>
  );
}

export function TagsInputItemDelete({
  className,
  children,
  ...props
}: React.ComponentProps<'button'>) {
  const ctx = useTags();
  const value = React.useContext(ItemContext);
  return (
    <button
      type="button"
      tabIndex={-1}
      data-slot="tags-input-item-delete"
      disabled={ctx.disabled}
      className={cn(
        'inline-flex size-4 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground',
        className,
      )}
      onClick={() => value !== null && ctx.remove(value)}
      {...props}
    >
      {children ?? <XIcon className="size-3" />}
    </button>
  );
}

export function TagsInputClear({ className, children, ...props }: React.ComponentProps<'button'>) {
  const ctx = useTags();
  return (
    <button
      type="button"
      data-slot="tags-input-clear"
      disabled={ctx.disabled}
      className={cn(
        'ml-auto inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground',
        className,
      )}
      onClick={() => ctx.clear()}
      {...props}
    >
      {children ?? <XIcon className="size-4" />}
    </button>
  );
}
