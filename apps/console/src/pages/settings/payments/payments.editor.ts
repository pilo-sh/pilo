import { useState } from 'react';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { PRICE_MATCH_FIELDS, PRICE_MISMATCH } from './payments.constants';
import { isExternalPriceId } from './payments.helpers';
import { useLinkPrice } from './payments.queries';
import type { PriceRow } from './payments.types';

// Linking one catalog price to the provider's price, in its own row: one row at a time. The API
// refuses a provider price that says something else than the catalog price, and the row says on
// what; any other failure is the page's.
export function usePriceLinkEditor() {
  const { t } = useI18n();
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
            const fields = PRICE_MATCH_FIELDS.filter((field) => error.fields.includes(field)).map(
              (field) => t(`payments.prices.fields.${field}`),
            );
            setProblem(t('payments.prices.mismatch', { fields: fields.join(', ') }));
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
