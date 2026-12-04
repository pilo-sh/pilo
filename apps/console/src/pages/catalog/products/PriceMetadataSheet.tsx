import { useState } from 'react';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { FormProblem } from '../CatalogParts';
import { MetadataFields } from '../MetadataFields';
import { useCatalogFormat } from '../catalog.format';
import { metadataProblems, metadataRecord, metadataRows, sameMetadata } from '../catalog.forms';
import { useSetPriceMetadata } from '../catalog.queries';
import type { CatalogPrice, MetadataRow } from '../catalog.types';

// A price's metadata, over its product's prices: the one thing about a price that changes. Nothing
// is sent when the pairs are the same.
export function PriceMetadataSheet({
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
  const save = useSetPriceMetadata();
  const [rows, setRows] = useState<MetadataRow[]>(() => metadataRows(price.metadata));
  const [problems, setProblems] = useState<string[]>([]);

  const submit = () => {
    save.reset();
    const found = metadataProblems(rows);
    setProblems(found);
    if (found.length) return;
    const metadata = metadataRecord(rows);
    if (sameMetadata(metadata, price.metadata ?? {})) onClose();
    else save.mutate({ id: price.id, metadata }, { onSuccess: onClose });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={t('priceMetadata.title')}
      description={format.priceName(price)}
      submitLabel={t('priceMetadata.save')}
      pending={save.isPending}
      error={save.error}
      onSubmit={submit}
    >
      <FormProblem message={problems.length ? t('metadata.invalid') : undefined} />
      <MetadataFields
        rows={rows}
        onChange={setRows}
        refused={[...problems, ...invalidFields(save.error)]}
        lead={t('metadata.priceLead')}
      />
    </FormSheet>
  );
}
