import { useState } from 'react';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { FormProblem } from '../CatalogParts';
import { MetadataFields } from '../MetadataFields';
import { useCatalogFormat } from '../catalog.format';
import {
  isMetadataProblem,
  metadataProblems,
  metadataRecord,
  metadataRows,
  sameMetadata,
  trialDaysValue,
  validTrialDays,
} from '../catalog.forms';
import { useUpdatePrice } from '../catalog.queries';
import type { CatalogPrice, MetadataRow, PriceEditInput } from '../catalog.types';
import { TrialField } from './TrialField';

// Changing a price, over its product's prices: its free trial (recurring prices, later sales only)
// and its metadata. Its amount and cadence never change. Only what changed is sent.
export function PriceEditSheet({
  price,
  open,
  onClose,
}: {
  price: CatalogPrice;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const format = useCatalogFormat();
  const update = useUpdatePrice();
  const recurring = price.type === 'recurring';
  const [trial, setTrial] = useState(price.trialDays ? String(price.trialDays) : '');
  const [rows, setRows] = useState<MetadataRow[]>(() => metadataRows(price.metadata));
  const [problems, setProblems] = useState<string[]>([]);
  const refused = [...problems, ...invalidFields(update.error)];

  const submit = () => {
    update.reset();
    const days = trialDaysValue(trial);
    const found = [...(validTrialDays(days) ? [] : ['trialDays']), ...metadataProblems(rows)];
    setProblems(found);
    if (found.length) return;
    const input: PriceEditInput = {};
    if (recurring && days !== (price.trialDays ?? null)) input.trialDays = days;
    const metadata = metadataRecord(rows);
    if (!sameMetadata(metadata, price.metadata ?? {})) input.metadata = metadata;
    if (!Object.keys(input).length) onClose();
    else update.mutate({ id: price.id, input }, { onSuccess: onClose });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={t('priceEdit.title')}
      description={format.priceName(price)}
      submitLabel={t('priceEdit.save')}
      pending={update.isPending}
      error={update.error}
      onSubmit={submit}
    >
      <FormProblem
        message={
          problems.length
            ? t(problems.some(isMetadataProblem) ? 'metadata.invalid' : 'errors.invalid')
            : undefined
        }
      />
      {recurring && (
        <TrialField
          id="price-edit-trial"
          value={trial}
          onChange={setTrial}
          invalid={refused.includes('trialDays')}
        />
      )}
      <MetadataFields
        rows={rows}
        onChange={setRows}
        refused={refused}
        lead={t('metadata.priceLead')}
      />
    </FormSheet>
  );
}
