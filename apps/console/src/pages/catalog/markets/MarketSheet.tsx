import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { Input } from '@shadcnstack/react/components/input';
import { Switch } from '@shadcnstack/react/components/switch';
import { CircleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { FormProblem } from '../CatalogParts';
import { MAX_COUNTRIES_PER_MARKET, PRODUCT_NAME_MAX_LENGTH } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { marketProblems } from '../catalog.forms';
import { useCreateMarket, useUpdateMarket } from '../catalog.queries';
import { countryClashes, currencyOptions, splitCountries } from '../catalog.rules';
import type { CatalogMarket, MarketEditInput } from '../catalog.types';
import { CodePicker } from '../CodePicker';
import { CountriesInput } from './CountriesInput';

// A market's sheet, over the markets. A new one: its key and currency (both fixed), its name and
// countries. An existing one: its name, its countries, and whether it is active. A country already
// in another active market is named before sending, as the API would refuse it. Only what changed
// is sent.
export function MarketSheet({
  open,
  stored,
  markets,
  onClose,
}: {
  open: boolean;
  stored: CatalogMarket | undefined;
  markets: readonly CatalogMarket[];
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const format = useCatalogFormat();
  const create = useCreateMarket();
  const update = useUpdateMarket(stored?.key ?? '');
  const mutation = stored ? update : create;
  const [key, setKey] = useState('');
  const [name, setName] = useState(stored?.name ?? '');
  const [countries, setCountries] = useState<string[]>(() => [...(stored?.countries ?? [])]);
  const [typed, setTyped] = useState('');
  const [currency, setCurrency] = useState('');
  const currencies = useMemo(() => currencyOptions(locale), [locale]);
  const [active, setActive] = useState(stored?.active ?? true);
  const [problems, setProblems] = useState<string[]>([]);
  const [unknownCodes, setUnknownCodes] = useState<string[]>([]);
  const clashes = active ? countryClashes(countries, markets, stored?.key) : [];
  const refused = new Set([
    ...problems,
    ...(mutation.error instanceof ApiError && mutation.error.code === 'MARKET_KEY_TAKEN'
      ? ['key']
      : invalidFields(mutation.error)),
  ]);
  const invalid = (field: string) => refused.has(field) || undefined;

  const changes = (market: CatalogMarket, list: string[]): MarketEditInput => {
    const input: MarketEditInput = {};
    if (name.trim() !== market.name) input.name = name.trim();
    if (list.toSorted().join() !== market.countries.toSorted().join()) input.countries = list;
    if (active !== market.active) input.active = active;
    return input;
  };

  const submit = () => {
    create.reset();
    update.reset();
    // What is still typed counts: it becomes codes, or is reported.
    const { known, unknown } = splitCountries(typed, locale);
    const list = [...new Set([...countries, ...known])].slice(0, MAX_COUNTRIES_PER_MARKET);
    setCountries(list);
    setTyped(unknown.join(' '));
    setUnknownCodes(unknown);
    const found = marketProblems(stored ? { name } : { key, name, currency }, unknown);
    setProblems(found);
    if (found.length) return;
    if (active && countryClashes(list, markets, stored?.key).length) return;
    if (stored) {
      const input = changes(stored, list);
      if (!Object.keys(input).length) onClose();
      else update.mutate(input, { onSuccess: onClose });
      return;
    }
    create.mutate(
      {
        key: key.trim(),
        name: name.trim(),
        countries: list,
        currency: currency.trim().toUpperCase(),
      },
      { onSuccess: onClose },
    );
  };

  const problem = unknownCodes.length
    ? t('marketSheet.unknown', { codes: unknownCodes.join(', ') })
    : problems.length
      ? t('errors.invalid')
      : undefined;

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={stored ? stored.name : t('marketSheet.newTitle')}
      description={
        stored
          ? t('marketSheet.editLead', { key: stored.key, currency: stored.currency })
          : t('marketSheet.newLead')
      }
      submitLabel={t(stored ? 'marketSheet.save' : 'marketSheet.create')}
      pending={mutation.isPending}
      error={mutation.error}
      onSubmit={submit}
    >
      <FormProblem message={problem} />
      <div className={stored ? 'contents' : 'grid gap-4 sm:grid-cols-2'}>
        {!stored && (
          <FormRow
            id="market-key"
            label={t('marketSheet.key')}
            description={t('marketSheet.keyHint')}
          >
            <Input
              id="market-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
              placeholder="UK"
              aria-invalid={invalid('key')}
            />
          </FormRow>
        )}
        <FormRow id="market-name" label={t('marketSheet.name')}>
          <Input
            id="market-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={PRODUCT_NAME_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={invalid('name')}
          />
        </FormRow>
      </div>
      <FormRow
        id="market-countries"
        label={t('marketSheet.countries')}
        description={t('marketSheet.countriesHint')}
      >
        <CountriesInput
          id="market-countries"
          countries={countries}
          onChange={setCountries}
          typed={typed}
          onTyped={setTyped}
          invalid={Boolean(invalid('countries')) || clashes.length > 0}
        />
      </FormRow>
      {clashes.length > 0 && (
        <Alert variant="warning" role="status">
          <CircleAlert aria-hidden="true" />
          <AlertTitle className="flex flex-col gap-1">
            {clashes.map((clash) => (
              <span key={clash.country}>
                {t('marketSheet.clash', {
                  country: clash.country,
                  market: clash.market.name,
                  key: clash.market.key,
                })}
              </span>
            ))}
          </AlertTitle>
        </Alert>
      )}
      {stored && countries.length > 0 && (
        <p className="text-xs text-foreground-secondary">
          {countries.map(format.country).join(', ')}
        </p>
      )}
      {!stored && (
        <FormRow
          id="market-currency"
          label={t('marketSheet.currency')}
          description={t('marketSheet.currencyHint')}
        >
          <CodePicker
            id="market-currency"
            options={currencies}
            value={currency || undefined}
            onChange={setCurrency}
            placeholder={t('catalogPicker.currency')}
            invalid={invalid('currency')}
          />
        </FormRow>
      )}
      {stored && (
        <div className="flex items-start gap-3 border-t border-border pt-5">
          <Switch
            id="market-active"
            checked={active}
            onCheckedChange={setActive}
            aria-describedby="market-active-hint"
          />
          <div className="flex flex-col gap-0.5">
            <label htmlFor="market-active" className="text-sm font-medium">
              {t('marketSheet.active')}
            </label>
            <p id="market-active-hint" className="text-xs text-foreground-secondary">
              {t('marketSheet.activeHint')}
            </p>
          </div>
        </div>
      )}
    </FormSheet>
  );
}
