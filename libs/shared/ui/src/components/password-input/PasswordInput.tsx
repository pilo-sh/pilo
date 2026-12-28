'use client';
// Password field with a built-in « Show / Hide » button — the design system's PasswordInput.
// Its labels are props (the design system has no texts). Visibility is controlled (visible/onVisibleChange) or internal.
import * as React from 'react';
import { Input } from '../input';
import { Button } from '../button';

type Props = Omit<React.ComponentProps<typeof Input>, 'type'> & {
  invalid?: boolean;
  showLabel?: string;
  hideLabel?: string;
  visible?: boolean;
  onVisibleChange?: (visible: boolean) => void;
};

export function PasswordInput({
  invalid,
  showLabel = 'Show',
  hideLabel = 'Hide',
  visible,
  onVisibleChange,
  className,
  ...props
}: Props) {
  const [own, setOwn] = React.useState(false);
  const shown = visible ?? own;
  const setShown = (v: boolean) => {
    if (visible === undefined) setOwn(v);
    onVisibleChange?.(v);
  };
  return (
    <div data-slot="password-input" className="relative flex">
      <Input
        {...props}
        type={shown ? 'text' : 'password'}
        className={['h-control-lg min-w-0 flex-1 rounded-input-lg pr-20', className]
          .filter(Boolean)
          .join(' ')}
        aria-invalid={invalid || undefined}
      />
      <Button
        type="button"
        variant="ghost"
        className="absolute top-1/2 right-1.5 h-7 -translate-y-1/2 rounded-control px-2 text-xs text-muted-foreground"
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
      >
        {shown ? hideLabel : showLabel}
      </Button>
    </div>
  );
}
