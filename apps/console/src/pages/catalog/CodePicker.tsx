import {
  Combobox,
  ComboboxAnchor,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '@shadcnstack/react/components/combobox';
import { useMemo, useState } from 'react';
import { useI18n } from '@/i18n/i18n';
import { PICKER_MAX_SHOWN } from './catalog.constants';
import { matchOptions } from './catalog.rules';
import type { CodeOption } from './catalog.types';

// A list to pick a country or a currency from: type a name or a code (accents aside), walk the
// matches with the arrows, Enter or a click chooses. Each option reads « name  CODE ».
export function CodePicker({
  id,
  options,
  value,
  onChange,
  placeholder,
  invalid,
  describedBy,
  keepEmpty,
}: {
  id: string;
  options: readonly CodeOption[];
  value?: string;
  onChange: (code: string) => void;
  placeholder: string;
  invalid?: boolean;
  describedBy?: string;
  // A picker that adds to a list (countries): it empties itself once a choice is made.
  keepEmpty?: boolean;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const shown = useMemo(
    () => matchOptions(options, query).slice(0, PICKER_MAX_SHOWN),
    [options, query],
  );
  const name = (code?: string) => {
    const one = options.find((option) => option.code === code);
    return one ? `${one.name} (${one.code})` : (code ?? '');
  };

  return (
    <Combobox
      value={keepEmpty ? undefined : value}
      onValueChange={(code) => {
        setQuery('');
        if (code) onChange(code);
      }}
      ignoreFilter
      // The list is placed under the field: shadcnstack positions it against the nearest
      // positioned parent, which is the root only when the root is relative.
      className="relative"
    >
      <ComboboxAnchor>
        <ComboboxInput
          id={id}
          size="md"
          displayValue={keepEmpty ? () => '' : name}
          onSearchChange={setQuery}
          placeholder={placeholder}
          spellCheck={false}
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
        <ComboboxTrigger aria-label={t('catalogPicker.open')} />
      </ComboboxAnchor>
      <ComboboxList>
        {shown.map((option) => (
          <ComboboxItem key={option.code} value={option.code}>
            <span className="flex w-full items-center justify-between gap-3">
              <span className="truncate">{option.name}</span>
              <span className="font-mono text-xs text-foreground-secondary">{option.code}</span>
            </span>
          </ComboboxItem>
        ))}
        <ComboboxEmpty>{t('catalogPicker.none')}</ComboboxEmpty>
      </ComboboxList>
    </Combobox>
  );
}
