import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { FactList, FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { FormProblem } from '../CatalogParts';
import { MetadataFields } from '../MetadataFields';
import { VisibilityField } from './VisibilityField';
import { PRODUCT_NAME_MAX_LENGTH } from '../catalog.constants';
import {
  isMetadataProblem,
  metadataProblems,
  metadataRecord,
  metadataRows,
  productNameProblem,
  sameMetadata,
} from '../catalog.forms';
import { useGroups, useUpdateProduct } from '../catalog.queries';
import type { CatalogProduct, MetadataRow, ProductEditInput } from '../catalog.types';

// Changing a product, over its page: its internal name, its group while it was never sold
// (PRODUCT_IN_USE otherwise), whether it is public or private, and its metadata. Its key and kind never change; what it gives changes with a new
// revision. Only what changed is sent.
export function ProductEditSheet({
  product,
  open,
  onClose,
}: {
  product: CatalogProduct;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const groups = useGroups();
  const update = useUpdateProduct(product.key);
  const [name, setName] = useState(product.name);
  const [group, setGroup] = useState(product.group ?? '');
  const [visibility, setVisibility] = useState(product.visibility);
  const [metadata, setMetadata] = useState<MetadataRow[]>(() => metadataRows(product.metadata));
  const [problems, setProblems] = useState<string[]>([]);
  const refused = [
    ...problems,
    ...(update.error instanceof ApiError && update.error.code === 'PRODUCT_IN_USE'
      ? ['groupKey']
      : invalidFields(update.error)),
  ];

  const submit = () => {
    update.reset();
    const found = [...(productNameProblem(name) ? ['name'] : []), ...metadataProblems(metadata)];
    setProblems(found);
    if (found.length) return;
    const input: ProductEditInput = {};
    if (name.trim() !== product.name) input.name = name.trim();
    if ((group || null) !== product.group) input.groupKey = group || null;
    if (visibility !== product.visibility) input.visibility = visibility;
    const record = metadataRecord(metadata);
    if (!sameMetadata(record, product.metadata)) input.metadata = record;
    if (!Object.keys(input).length) {
      onClose();
      return;
    }
    update.mutate(input, { onSuccess: onClose });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={t('productEdit.title', { name: product.name })}
      description={t('productEdit.lead')}
      submitLabel={t('productEdit.save')}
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
      <FactList
        items={[
          { label: t('productNew.key'), value: <span className="font-mono">{product.key}</span> },
          { label: t('productNew.kind'), value: t(`products.kinds.${product.kind}`) },
        ]}
      />
      <FormRow
        id="product-edit-name"
        label={t('productNew.name')}
        description={t('productNew.nameHint')}
      >
        <Input
          id="product-edit-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={PRODUCT_NAME_MAX_LENGTH}
          autoComplete="off"
          aria-invalid={refused.includes('name') || undefined}
        />
      </FormRow>
      <FormRow
        id="product-edit-group"
        label={t('productNew.group')}
        description={t('productNew.groupHint')}
      >
        <NativeSelect
          id="product-edit-group"
          className="w-full"
          value={group}
          onChange={(event) => setGroup(event.target.value)}
          aria-invalid={refused.includes('groupKey') || undefined}
        >
          <NativeSelectOption value="">{t('productNew.noGroup')}</NativeSelectOption>
          {(groups.data ?? []).map((one) => (
            <NativeSelectOption key={one.key} value={one.key}>
              {t(`productNew.selections.${one.selection}`, { name: one.name })}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
      <VisibilityField id="product-edit-visibility" value={visibility} onChange={setVisibility} />
      <MetadataFields
        rows={metadata}
        onChange={setMetadata}
        refused={refused}
        lead={t('metadata.productLead')}
      />
    </FormSheet>
  );
}
