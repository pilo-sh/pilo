'use client';
// the design system's ToggleGroup. Not Radix here: Radix renders a single-choice group as
// radios (`role="radio"`, `aria-checked`) and writes `data-radix-collection-item`, where reka keeps toggle
// buttons in a `role="group"`. This is an in-house mirror of reka's render:
// - the root: `role="group"`, `dir`, `data-orientation`, `outline: none`, and tabindex -1 until mount, then 0
//   while it has a focusable item (reka's RovingFocusGroup);
// - each item: `type="button"`, `aria-pressed`, `data-state` on/off, `data-disabled` + `disabled`, the bare
//   `data-reka-collection-item` marker, `data-active` on a pressed item, `value`, and tabindex -1 until it
//   becomes the tab stop (the last focused item);
// - keyboard: Tab enters on the pressed item (else the tab stop, else the first), arrows move focus without
//   pressing (both axes unless `orientation` is set, left/right flipped in rtl), Home/End, `loop`;
// - inside a form with a `name`, one hidden input per value, reka's masking style verbatim.
// The group provides variant/size/spacing; items inherit them unless they set their own.
import * as React from 'react';
import { cn } from '../../lib/utils';
import { toggleVariants, type ToggleVariants } from '../toggle';

const hiddenInputStyle: React.CSSProperties = {
  position: 'absolute',
  border: 0,
  width: '1px',
  height: '1px',
  padding: 0,
  margin: '-1px',
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
  wordWrap: 'normal',
  top: '-1px',
  left: '-1px',
};

type Orientation = 'horizontal' | 'vertical';
type Dir = 'ltr' | 'rtl';

type Ctx = {
  variant?: ToggleVariants['variant'];
  size?: ToggleVariants['size'];
  spacing?: number;
  pressed: (v: string) => boolean;
  toggle: (v: string) => void;
  disabled: boolean;
  rovingFocus: boolean;
  orientation?: Orientation;
  tabStop: string | null;
  setTabStop: (v: string) => void;
};
const ToggleGroupContext = React.createContext<Ctx | null>(null);

type Common = Omit<React.ComponentProps<'div'>, 'defaultValue' | 'dir' | 'onChange'> & {
  variant?: ToggleVariants['variant'];
  size?: ToggleVariants['size'];
  spacing?: number;
  disabled?: boolean;
  rovingFocus?: boolean;
  orientation?: Orientation;
  dir?: Dir;
  loop?: boolean;
  name?: string;
  required?: boolean;
};
type Single = Common & {
  type: 'single';
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
};
type Multiple = Common & {
  type: 'multiple';
  value?: string[];
  defaultValue?: string[];
  onValueChange?: (value: string[]) => void;
};
export type ToggleGroupProps = Single | Multiple;

const ITEM = '[data-slot=toggle-group-item]';

export function ToggleGroup(props: ToggleGroupProps) {
  const {
    type,
    value,
    defaultValue,
    onValueChange,
    variant,
    size,
    spacing = 0,
    disabled = false,
    rovingFocus = true,
    orientation,
    dir = 'ltr',
    loop = true,
    name,
    required,
    className,
    style,
    children,
    onFocus,
    onBlur,
    onMouseDown,
    onKeyDown,
    ...rest
  } = props;
  const multiple = type === 'multiple';
  // single: '' means nothing pressed, as with Radix, so hosts keep their value shape
  const [inner, setInner] = React.useState<string | string[]>(defaultValue ?? (multiple ? [] : ''));
  const current = value ?? inner;
  const list = React.useMemo(
    () => (Array.isArray(current) ? current : current ? [current] : []),
    [current],
  );

  const ref = React.useRef<HTMLDivElement | null>(null);
  // like reka's useFormControl: true until the element proves it is NOT in a form, so the server HTML carries the inputs
  const [inForm, setInForm] = React.useState(true);
  // reka counts focusable items as they mount: 0 in the server HTML, so the root starts at -1
  const [hasFocusable, setHasFocusable] = React.useState(false);
  const [tabStop, setTabStop] = React.useState<string | null>(null);
  const [tabbingBackOut, setTabbingBackOut] = React.useState(false);
  const clickFocus = React.useRef(false);

  const focusable = () => [
    ...(ref.current?.querySelectorAll<HTMLButtonElement>(`${ITEM}:not([disabled])`) ?? []),
  ];
  React.useEffect(() => setInForm(Boolean(ref.current?.closest('form'))), []);
  React.useEffect(() => {
    const has = focusable().length > 0;
    if (has !== hasFocusable) setHasFocusable(has);
  });

  const toggle = React.useCallback(
    (v: string) => {
      if (multiple) {
        const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
        setInner(next);
        (onValueChange as ((x: string[]) => void) | undefined)?.(next);
      } else {
        const next = list[0] === v ? '' : v;
        setInner(next);
        (onValueChange as ((x: string) => void) | undefined)?.(next);
      }
    },
    [multiple, list, onValueChange],
  );

  const ctx = React.useMemo<Ctx>(
    () => ({
      variant,
      size,
      spacing,
      pressed: (v) => list.includes(v),
      toggle,
      disabled,
      rovingFocus,
      orientation,
      tabStop,
      setTabStop,
    }),
    [variant, size, spacing, list, toggle, disabled, rovingFocus, orientation, tabStop],
  );

  const roving: React.HTMLAttributes<HTMLDivElement> = rovingFocus
    ? {
        tabIndex: tabbingBackOut || !hasFocusable ? -1 : 0,
        ...(orientation ? { 'data-orientation': orientation } : {}),
        onMouseDown: (e) => {
          clickFocus.current = true;
          onMouseDown?.(e);
        },
        onFocus: (e) => {
          onFocus?.(e);
          const keyboard = !clickFocus.current;
          clickFocus.current = false;
          if (e.target !== e.currentTarget || !keyboard || tabbingBackOut) return;
          const items = focusable();
          (
            items.find((el) => el.dataset.state === 'on') ??
            items.find((el) => el.value === tabStop) ??
            items[0]
          )?.focus();
        },
        onBlur: (e) => {
          setTabbingBackOut(false);
          onBlur?.(e);
        },
        onKeyDown: (e) => {
          onKeyDown?.(e);
          const target = e.target as HTMLButtonElement;
          if (e.defaultPrevented || !target.matches?.(ITEM)) return;
          if (e.key === 'Tab' && e.shiftKey) {
            setTabbingBackOut(true);
            return;
          }
          const step = intent(e.key, orientation, dir);
          const items = focusable();
          if (step == null || !items.length) return;
          e.preventDefault();
          const at = items.indexOf(target);
          let next: HTMLButtonElement | undefined;
          if (step === 'first') next = items[0];
          else if (step === 'last') next = items[items.length - 1];
          else {
            const i = at + step;
            next = loop
              ? items[(i + items.length) % items.length]
              : items[Math.min(Math.max(i, 0), items.length - 1)];
          }
          next?.focus();
        },
      }
    : { onMouseDown, onFocus, onBlur, onKeyDown };

  return (
    <ToggleGroupContext.Provider value={ctx}>
      <div
        {...(rovingFocus ? {} : { dir })}
        data-slot="toggle-group"
        data-size={size}
        data-variant={variant}
        data-spacing={spacing}
        style={
          {
            ...style,
            '--gap': spacing,
            ...(rovingFocus ? { outline: 'none' } : {}),
          } as React.CSSProperties
        }
        className={cn(
          'group/toggle-group flex w-fit items-center gap-[--spacing(var(--gap))] rounded-control data-[spacing=default]:data-[variant=outline]:shadow-(--shadow-control)',
          className,
        )}
        {...roving}
        {...(rovingFocus ? { dir } : {})}
        role="group"
        ref={ref}
        {...rest}
      >
        {children}
        {inForm && name ? (
          multiple ? (
            list.map((v, i) => (
              <input
                key={v}
                aria-hidden="true"
                data-hidden=""
                tabIndex={-1}
                style={hiddenInputStyle}
                value={v}
                name={`${name}[${i}]`}
                required={required}
                onChange={() => {}}
              />
            ))
          ) : (
            <input
              aria-hidden="true"
              data-hidden=""
              tabIndex={-1}
              style={hiddenInputStyle}
              {...(list[0] ? { value: list[0] } : {})}
              name={name}
              required={required}
              onChange={() => {}}
            />
          )
        ) : null}
      </div>
    </ToggleGroupContext.Provider>
  );
}

function intent(
  key: string,
  orientation: Orientation | undefined,
  dir: Dir,
): 1 | -1 | 'first' | 'last' | null {
  if (key === 'Home' || key === 'PageUp') return 'first';
  if (key === 'End' || key === 'PageDown') return 'last';
  if (orientation !== 'vertical' && (key === 'ArrowLeft' || key === 'ArrowRight'))
    return (key === 'ArrowRight') === (dir === 'ltr') ? 1 : -1;
  if (orientation !== 'horizontal' && key === 'ArrowDown') return 1;
  if (orientation !== 'horizontal' && key === 'ArrowUp') return -1;
  return null;
}

type ItemProps = Omit<React.ComponentProps<'button'>, 'value'> & {
  value: string;
  variant?: ToggleVariants['variant'];
  size?: ToggleVariants['size'];
};

export function ToggleGroupItem({
  value,
  disabled,
  variant,
  size,
  className,
  onClick,
  onFocus,
  onMouseDown,
  ...props
}: ItemProps) {
  const ctx = React.useContext(ToggleGroupContext);
  if (!ctx) throw new Error('ToggleGroupItem must live under <ToggleGroup />');
  const on = ctx.pressed(value);
  const isDisabled = Boolean(disabled || ctx.disabled);
  const v = ctx.variant || variant;
  const s = ctx.size || size;
  return (
    <button
      type="button"
      aria-pressed={on}
      data-state={on ? 'on' : 'off'}
      {...(isDisabled ? { 'data-disabled': '', disabled: true } : {})}
      data-slot="toggle-group-item"
      data-variant={v}
      data-size={s}
      data-spacing={ctx.spacing}
      className={cn(
        toggleVariants({ variant: v, size: s }),
        'w-auto min-w-0 shrink-0 px-3 focus:z-10 focus-visible:z-10',
        'data-[spacing=0]:rounded-none data-[spacing=0]:shadow-none data-[spacing=0]:first:rounded-l-md data-[spacing=0]:last:rounded-r-md data-[spacing=0]:data-[variant=outline]:border-l-0 data-[spacing=0]:data-[variant=outline]:first:border-l',
        className,
      )}
      {...(ctx.rovingFocus
        ? {
            'data-reka-collection-item': '',
            tabIndex: ctx.tabStop === value && !isDisabled ? 0 : -1,
            ...(ctx.orientation ? { 'data-orientation': ctx.orientation } : {}),
            ...(on ? { 'data-active': '' } : {}),
          }
        : {})}
      value={value}
      onMouseDown={(e) => {
        onMouseDown?.(e);
        // reka: a disabled item never takes focus; an enabled one becomes the tab stop
        if (isDisabled) e.preventDefault();
        else if (ctx.rovingFocus) ctx.setTabStop(value);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        if (ctx.rovingFocus && !isDisabled) ctx.setTabStop(value);
      }}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented && !isDisabled) ctx.toggle(value);
      }}
      {...props}
    />
  );
}
