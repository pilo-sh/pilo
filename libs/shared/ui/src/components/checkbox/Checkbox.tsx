'use client';
// The checkbox — the design system's Checkbox, mirroring reka's markup rather than Radix's:
// aria-required always written, no value attribute on the button, and the hidden form input appears only on the
// client, inside a form, when a name is given (reka renders none on the server). Radix-compatible props
// (checked / defaultChecked / onCheckedChange) so callers need not change.
import * as React from 'react';
import { Check } from 'lucide-react';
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

export function Checkbox({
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
        role="checkbox"
        data-slot="checkbox"
        data-state={isChecked ? 'checked' : 'unchecked'}
        aria-checked={isChecked}
        aria-required={Boolean(required)}
        className={cn(
          'peer border-input data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:border-primary aria-invalid:ring-destructive-border aria-invalid:border-destructive size-4 shrink-0 rounded-[4px] border shadow-(--shadow-control) transition-shadow cursor-pointer outline-none focus-ring disabled:cursor-not-allowed disabled:opacity-50',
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
        {isChecked ? (
          <span
            data-slot="checkbox-indicator"
            data-state="checked"
            style={{ pointerEvents: 'none' }}
            className="grid place-content-center text-current transition-none"
          >
            <Check className="size-3.5" />
          </span>
        ) : null}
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
