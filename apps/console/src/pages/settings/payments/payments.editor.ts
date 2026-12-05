import { useState } from 'react';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import type { ValueDifference } from '@/lib/api.types';
import { formatMoney } from '@/lib/format';
import { PRICE_MATCH_FIELDS, PRICE_MISMATCH } from './payments.constants';
import { isExternalPriceId } from './payments.helpers';
import { useLinkPrice } from './payments.queries';
import type { PriceRow } from './payments.types';

// Linking one catalog price to the provider's price, in its own row: one row at a time. The API
// refuses a provider price that says something else than the catalog price, and the row says on
// what; any other failure is the page's.
export function usePriceLinkEditor() {
  const { t, locale } = useI18n();
  const link = useLinkPrice();
  const [row, setRow] = useState<PriceRow>();
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState<string>();

  const start = (next: PriceRow) => {
    link.reset();
    setProblem(undefined);
    setValue(next.mapping?.externalPriceId ?? '');
    setRow(next);
  };
  const cancel = () => {
    link.reset();
    setProblem(undefined);
    setRow(undefined);
  };
  const submit = () => {
    if (!row || link.isPending) return;
    setProblem(undefined);
    const externalPriceId = value.trim();
    if (!isExternalPriceId(externalPriceId)) {
      setProblem(t('payments.prices.required'));
      return;
    }
    link.mutate(
      { priceId: row.price.id, externalPriceId },
      {
        onSuccess: () => setRow(undefined),
        onError: (error) => {
          if (error instanceof ApiError && error.code === PRICE_MISMATCH) {
            // « intervalle : Mois au catalogue, Ans chez le prestataire », else the fields alone.
            const shown = (field: string, one: ValueDifference['catalog']): string => {
              if (one === null) return '—';
              if (field === 'amount' && typeof one === 'number')
                return formatMoney(locale, one, row.price.currency);
              if (field === 'interval') return t(`priceNew.intervals.${String(one)}`);
              if (field === 'type') return t(`priceNew.types.${String(one)}`);
              if (field === 'active')
                return t(one ? 'payments.prices.activeYes' : 'payments.prices.activeNo');
              return String(one);
            };
            const differences = (error.differences ?? []).filter((one) =>
              PRICE_MATCH_FIELDS.includes(one.field),
            );
            const fields = differences.length
              ? differences.map((one) =>
                  t('payments.prices.difference', {
                    field: t(`payments.prices.fields.${one.field}`),
                    catalog: shown(one.field, one.catalog),
                    provider: shown(one.field, one.provider),
                  }),
                )
              : PRICE_MATCH_FIELDS.filter((field) => error.fields.includes(field)).map((field) =>
                  t(`payments.prices.fields.${field}`),
                );
            setProblem(t('payments.prices.mismatch', { fields: fields.join(' ; ') }));
          }
        },
      },
    );
  };
  const failure =
    link.error && !(link.error instanceof ApiError && link.error.code === PRICE_MISMATCH)
      ? link.error
      : undefined;

  return {
    editing: (candidate: PriceRow) => row?.price.id === candidate.price.id,
    value,
    setValue,
    problem,
    failure,
    pending: link.isPending,
    start,
    cancel,
    submit,
  };
}
