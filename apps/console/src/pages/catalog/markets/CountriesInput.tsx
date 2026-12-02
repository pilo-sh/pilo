import { Badge } from '@shadcnstack/react/components/badge';
import { X } from 'lucide-react';
import { useMemo } from 'react';
import { useI18n } from '@/i18n/i18n';
import { CodePicker } from '../CodePicker';
import { MAX_COUNTRIES_PER_MARKET } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { countryOptions } from '../catalog.rules';

// A market's countries: the chosen ones as removable chips (name and code), then a list to add
// one more, searched by name or code. Only countries not chosen yet are offered.
export function CountriesInput({
  id,
  countries,
  onChange,
  onTyped,
  invalid,
  describedBy,
}: {
  id: string;
  countries: readonly string[];
  onChange: (countries: string[]) => void;
  // Kept for the form, which sends what is typed and not picked: a pick leaves nothing typed.
  typed: string;
  onTyped: (typed: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const { t, locale } = useI18n();
  const format = useCatalogFormat();
  const all = useMemo(() => countryOptions(locale), [locale]);
  const left = useMemo(() => all.filter((one) => !countries.includes(one.code)), [all, countries]);

  return (
    <div className="flex flex-col gap-2">
      {countries.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {countries.map((code) => (
            <li key={code}>
              <Badge variant="outline" className="gap-1.5 py-1 pr-1 pl-2 text-sm font-normal">
                {format.country(code)}
                <span className="font-mono text-xs text-foreground-secondary">{code}</span>
                <button
                  type="button"
                  onClick={() => onChange(countries.filter((one) => one !== code))}
                  className="rounded-sm p-0.5 text-foreground-secondary hover:bg-muted hover:text-foreground"
                  aria-label={t('marketSheet.removeCountry', { country: format.country(code) })}
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      )}
      {countries.length < MAX_COUNTRIES_PER_MARKET && (
        <CodePicker
          id={id}
          options={left}
          keepEmpty
          onChange={(code) => {
            onChange([...countries, code]);
            onTyped('');
          }}
          placeholder={t('marketSheet.addCountry')}
          invalid={invalid}
          describedBy={describedBy}
        />
      )}
    </div>
  );
}
