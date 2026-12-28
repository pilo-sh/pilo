'use client';
// The toggle — the design system's Switch, mirroring reka's markup (see Checkbox for the rules:
// aria-required always written, no value attribute, hidden form input client-side only). Radix-compatible props.
import * as React from 'react';
import { cn } from '../../lib/utils';

type Props = Omit<React.ComponentProps<'button'>, 'onChange' | 'value'> & {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  required?: boolean;
  name?: string;
  value?: string;
};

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

export function Switch({
  checked,
  defaultChecked,
  onCheckedChange,
  required,
  name,
  value = 'on',
  className,
  onClick,
  onKeyDown,
  ...props
}: Props) {
  const [inner, setInner] = React.useState(Boolean(defaultChecked));
  const isChecked = checked ?? inner;
  const ref = React.useRef<HTMLButtonElement | null>(null);
  // like reka's useFormControl: true until the element proves it is NOT in a form — so the server HTML
  // carries the hidden input and the form submits before hydration
  const [inForm, setInForm] = React.useState(true);
  React.useEffect(() => {
    setInForm(Boolean(ref.current?.closest('form')));
  }, []);
  const toggle = () => {
    const next = !isChecked;
    if (checked === undefined) setInner(next);
    onCheckedChange?.(next);
  };
  return (
    <>
      <button
        ref={ref}
        type="button"
        role="switch"
        data-slot="switch"
        data-state={isChecked ? 'checked' : 'unchecked'}
        aria-checked={isChecked}
        aria-required={Boolean(required)}
        value={value}
        className={cn(
          'peer data-[state=checked]:bg-primary data-[state=unchecked]:bg-input dark:data-[state=unchecked]:bg-input/80 inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent shadow-(--shadow-control) transition-all cursor-pointer outline-none focus-ring disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        onClick={(e) => {
          toggle();
          onClick?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault();
          onKeyDown?.(e);
        }}
        {...props}
      >
        <span
          data-slot="switch-thumb"
          data-state={isChecked ? 'checked' : 'unchecked'}
          className="bg-background dark:data-[state=unchecked]:bg-foreground dark:data-[state=checked]:bg-primary-foreground pointer-events-none block size-4 rounded-full ring-0 transition-transform data-[state=checked]:translate-x-[calc(100%-2px)] data-[state=unchecked]:translate-x-0"
        />
      </button>
      {inForm && name ? (
        <input
          type="checkbox"
          aria-hidden="true"
          data-hidden=""
          tabIndex={-1}
          name={name}
          value={value}
          checked={isChecked}
          required={required}
          disabled={props.disabled}
          onChange={() => {}}
          style={hiddenInputStyle}
        />
      ) : null}
    </>
  );
}
