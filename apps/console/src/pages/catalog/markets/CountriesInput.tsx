import {
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
} from '@shadcnstack/react/components/tags-input';
import { useI18n } from '@/i18n/i18n';
import { COUNTRY_SEPARATOR_KEYS, MAX_COUNTRIES_PER_MARKET } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { splitCountries } from '../catalog.rules';

// A market's countries as codes: what is typed (« gb ie », pasted lists too) is added on Enter,
// space, comma or leaving the field; Backspace in an empty field removes the last one. A code the
// browser does not know as a country stays typed, and the form says which.
export function CountriesInput({
  id,
  countries,
  onChange,
  typed,
  onTyped,
  invalid,
  describedBy,
}: {
  id: string;
  countries: readonly string[];
  onChange: (countries: string[]) => void;
  // What is typed and not yet a code: the form flushes it before sending.
  typed: string;
  onTyped: (typed: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const { t, locale } = useI18n();
  const format = useCatalogFormat();

  const flush = () => {
    const { known, unknown } = splitCountries(typed, locale);
    if (known.length) {
      onChange([...new Set([...countries, ...known])].slice(0, MAX_COUNTRIES_PER_MARKET));
    }
    onTyped(unknown.join(' '));
  };

  return (
    <TagsInput value={[...countries]} onValueChange={onChange} aria-invalid={invalid}>
      {countries.map((code) => (
        <TagsInputItem key={code} value={code} title={format.country(code)}>
          <TagsInputItemText className="font-mono" />
          <TagsInputItemDelete
            aria-label={t('marketSheet.removeCountry', { country: format.country(code) })}
          />
        </TagsInputItem>
      ))}
      <TagsInputInput
        id={id}
        value={typed}
        onChange={(event) => onTyped(event.target.value)}
        onBlur={flush}
        onKeyDown={(event) => {
          if (COUNTRY_SEPARATOR_KEYS.includes(event.key)) {
            event.preventDefault();
            flush();
          } else if (event.key === 'Backspace' && !typed) {
            event.preventDefault();
            onChange(countries.slice(0, -1));
          }
        }}
        spellCheck={false}
        placeholder={t('marketSheet.addCountry')}
        aria-invalid={invalid}
        aria-describedby={describedBy}
      />
    </TagsInput>
  );
}
