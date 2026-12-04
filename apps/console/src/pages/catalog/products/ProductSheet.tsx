import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { FormProblem, SegmentedChoice } from '../CatalogParts';
import { PRODUCT_KINDS, PRODUCT_NAME_MAX_LENGTH } from '../catalog.constants';
import {
  emptyProductForm,
  isGrantProblem,
  isMetadataProblem,
  knownEntitlementTypes,
  productInput,
  productProblems,
} from '../catalog.forms';
import { useCreateProduct } from '../catalog.queries';
import type { CatalogGroup, CatalogProduct, ProductForm } from '../catalog.types';
import { MetadataFields } from '../MetadataFields';
import { GrantsFields } from './GrantRows';
import { VisibilityField } from './VisibilityField';

// Creating a product, over the list: its key and kind (both fixed), its internal name, its group,
// and what its first revision gives. The product is live once created; its page opens on its
// prices, which come next.
export function ProductSheet({
  open,
  onClose,
  products,
  groups,
}: {
  open: boolean;
  onClose: () => void;
  products: readonly CatalogProduct[];
  groups: readonly CatalogGroup[];
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const create = useCreateProduct();
  const [form, setForm] = useState<ProductForm>(emptyProductForm);
  const [problems, setProblems] = useState<string[]>([]);
  const known = useMemo(() => knownEntitlementTypes(products), [products]);

  const apiFields =
    create.error instanceof ApiError && create.error.code === 'PRODUCT_KEY_TAKEN'
      ? ['key']
      : invalidFields(create.error);
  const refused = [...problems, ...apiFields];
  const invalid = (field: string) => refused.includes(field) || undefined;
  const set = (patch: Partial<ProductForm>) => setForm((current) => ({ ...current, ...patch }));

  const submit = () => {
    create.reset();
    const found = productProblems(form, known);
    setProblems(found);
    if (found.length) return;
    create.mutate(productInput(form), {
      onSuccess: (product) => void navigate(routePath('productPrices', { product: product.key })),
    });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t('productNew.title')}
      description={t('productNew.lead')}
      submitLabel={t('productNew.create')}
      pending={create.isPending}
      error={create.error}
      onSubmit={submit}
      wide
    >
      <FormProblem
        message={
          problems.length
            ? t(
                problems.some(isGrantProblem)
                  ? 'productNew.grantsInvalid'
                  : problems.some(isMetadataProblem)
                    ? 'metadata.invalid'
                    : 'errors.invalid',
              )
            : undefined
        }
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormRow id="product-key" label={t('productNew.key')} description={t('productNew.keyHint')}>
          <Input
            id="product-key"
            value={form.key}
            onChange={(event) => set({ key: event.target.value })}
            className="font-mono"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="BUSINESS"
            aria-invalid={invalid('key')}
          />
        </FormRow>
        <FormRow
          id="product-name"
          label={t('productNew.name')}
          description={t('productNew.nameHint')}
        >
          <Input
            id="product-name"
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            maxLength={PRODUCT_NAME_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={invalid('name')}
          />
        </FormRow>
      </div>
      <div className="flex flex-col gap-2">
        <p id="product-kind" className="text-sm font-medium">
          {t('productNew.kind')}
        </p>
        <SegmentedChoice
          labelledby="product-kind"
          value={form.kind}
          onChange={(kind) => set({ kind })}
          options={PRODUCT_KINDS.map((kind) => ({
            value: kind,
            label: t(`products.kinds.${kind}`),
          }))}
          className="w-full"
        />
        <p className="text-xs text-foreground-secondary">{t('productNew.kindHint')}</p>
      </div>
      <VisibilityField
        id="product-visibility"
        value={form.visibility}
        onChange={(visibility) => set({ visibility })}
      />
      <FormRow
        id="product-group"
        label={t('productNew.group')}
        description={t('productNew.groupHint')}
      >
        <NativeSelect
          id="product-group"
          className="w-full"
          value={form.group}
          onChange={(event) => set({ group: event.target.value })}
          aria-invalid={invalid('groupKey')}
        >
          <NativeSelectOption value="">{t('productNew.noGroup')}</NativeSelectOption>
          {groups.map((group) => (
            <NativeSelectOption key={group.key} value={group.key}>
              {t(`productNew.selections.${group.selection}`, { name: group.name })}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
      <GrantsFields
        value={form}
        onChange={(grants) => set(grants)}
        refused={refused}
        entitlementsLead={t('productNew.entitlements.lead')}
      />
      <MetadataFields
        rows={form.metadata}
        onChange={(metadata) => set({ metadata })}
        refused={refused}
        lead={t('metadata.productLead')}
      />
    </FormSheet>
  );
}
