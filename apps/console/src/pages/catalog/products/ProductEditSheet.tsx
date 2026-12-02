import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { FactList, FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { FormProblem } from '../CatalogParts';
import { PRODUCT_NAME_MAX_LENGTH } from '../catalog.constants';
import { productNameProblem } from '../catalog.forms';
import { useGroups, useUpdateProduct } from '../catalog.queries';
import type { CatalogProduct, ProductEditInput } from '../catalog.types';

// Changing a product, over its page: its internal name, and its group while it was never sold
// (PRODUCT_IN_USE otherwise). Its key and kind never change; what it gives changes with a new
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
  const [nameRefused, setNameRefused] = useState(false);
  const refused =
    update.error instanceof ApiError && update.error.code === 'PRODUCT_IN_USE'
      ? ['groupKey']
      : invalidFields(update.error);

  const submit = () => {
    update.reset();
    const refusedName = productNameProblem(name);
    setNameRefused(refusedName);
    if (refusedName) return;
    const input: ProductEditInput = {};
    if (name.trim() !== product.name) input.name = name.trim();
    if ((group || null) !== product.group) input.groupKey = group || null;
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
      <FormProblem message={nameRefused ? t('errors.invalid') : undefined} />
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
          aria-invalid={nameRefused || refused.includes('name') || undefined}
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
    </FormSheet>
  );
}
