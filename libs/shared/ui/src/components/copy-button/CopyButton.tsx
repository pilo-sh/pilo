'use client';
// the design system's CopyButton. Copies `value` to the clipboard: a real <button> in the server
// HTML, Button's variants and sizes. The words are the host's: `label` (Copy), then `copiedLabel` (Copied) for
// `resetAfter` ms once the copy succeeded. A polite status beside the button announces the copied label to screen
// readers; the button keeps its own name. The copy runs from the click only, so nothing touches the clipboard
// before mount. `data-state` is idle or copied.
import * as React from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button, type ButtonVariants } from '../button';
import { copyText } from './copy';

type Props = Omit<React.ComponentProps<'button'>, 'value' | 'children' | 'type'> & {
  value: string;
  label: string;
  copiedLabel: string;
  variant?: ButtonVariants['variant'];
  size?: Exclude<ButtonVariants['size'], `icon${string}`>;
  resetAfter?: number;
  onCopied?: (value: string) => void;
  onCopyError?: (value: string) => void;
};

export function CopyButton({
  value,
  label,
  copiedLabel,
  variant,
  size,
  resetAfter = 2000,
  onCopied,
  onCopyError,
  disabled,
  className,
  onClick,
  ...props
}: Props) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    const ok = await copyText(value);
    if (!ok) {
      onCopyError?.(value);
      return;
    }
    setCopied(true);
    onCopied?.(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), resetAfter);
  };

  return (
    <>
      <Button
        {...props}
        type="button"
        data-slot="copy-button"
        data-state={copied ? 'copied' : 'idle'}
        variant={variant}
        size={size}
        disabled={disabled}
        className={cn(className)}
        onClick={(e) => {
          onClick?.(e);
          if (!e.defaultPrevented && !disabled) void copy();
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        <span>{copied ? copiedLabel : label}</span>
      </Button>
      <span data-slot="copy-button-status" role="status" className="sr-only">
        {copied ? copiedLabel : ''}
      </span>
    </>
  );
}
