'use client';
// A row of selectable cards or swatches — the design system's ChoiceboxGroup. Native radios or
// checkboxes underneath: the choice submits with the form and works before hydration; `required` reaches the real
// radios. Named by `label` (hidden legend) or `labelledby` (a visible title). The row wraps at 390px.
import * as React from 'react';
import { cn } from '../../lib/utils';

type Value = string | string[] | null;
type Ctx = {
  name: string;
  type: 'radio' | 'checkbox';
  required: boolean;
  isChecked: (value: string) => boolean;
  toggle: (value: string) => void;
};
const ChoiceboxContext = React.createContext<Ctx | null>(null);
export function useChoicebox() {
  const ctx = React.useContext(ChoiceboxContext);
  if (!ctx) throw new Error('Choicebox and Swatch live inside a ChoiceboxGroup');
  return ctx;
}

type Props = React.ComponentProps<'fieldset'> & {
  label?: string;
  labelledby?: string;
  value?: Value;
  onValueChange?: (value: string | string[]) => void;
  name?: string;
  type?: 'radio' | 'checkbox';
  required?: boolean;
};

export function ChoiceboxGroup({
  label,
  labelledby,
  value = null,
  onValueChange,
  name,
  type = 'radio',
  required,
  disabled,
  className,
  children,
  ...props
}: Props) {
  const fallbackName = React.useId();
  const ctx = React.useMemo<Ctx>(
    () => ({
      name: name ?? fallbackName,
      type,
      required: Boolean(required) && type === 'radio',
      isChecked: (v) => (Array.isArray(value) ? value.includes(v) : value === v),
      toggle: (v) => {
        if (type === 'checkbox') {
          const current = Array.isArray(value) ? value : [];
          onValueChange?.(current.includes(v) ? current.filter((x) => x !== v) : [...current, v]);
        } else onValueChange?.(v);
      },
    }),
    [name, fallbackName, type, required, value, onValueChange],
  );
  return (
    <fieldset
      data-slot="choicebox-group"
      disabled={disabled}
      aria-labelledby={labelledby}
      className={cn('flex min-w-0 flex-wrap gap-2 border-0 p-0', className)}
      {...props}
    >
      {label && !labelledby ? <legend className="sr-only">{label}</legend> : null}
      <ChoiceboxContext.Provider value={ctx}>{children}</ChoiceboxContext.Provider>
    </fieldset>
  );
}
