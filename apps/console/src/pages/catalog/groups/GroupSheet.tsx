import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { FormProblem } from '../CatalogParts';
import { GROUP_SELECTIONS, PRODUCT_NAME_MAX_LENGTH } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { groupProblems } from '../catalog.forms';
import { useCreateGroup, useUpdateGroup } from '../catalog.queries';
import { defaultProductChoices, defaultProductValue } from '../catalog.rules';
import type {
  CatalogGroup,
  CatalogProduct,
  GroupEditInput,
  GroupSelection,
} from '../catalog.types';

// A group's sheet, over the groups. A new one: its key and selection (both fixed) and its name.
// An existing one: its name and, for a one-at-a-time group, its default product, the one an
// organization gets when it has none of the group (a recurring price of a product of the group).
export function GroupSheet({
  open,
  stored,
  products,
  onClose,
}: {
  open: boolean;
  stored: CatalogGroup | undefined;
  products: readonly CatalogProduct[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const format = useCatalogFormat();
  const create = useCreateGroup();
  const update = useUpdateGroup(stored?.key ?? '');
  const mutation = stored ? update : create;
  const [key, setKey] = useState('');
  const [name, setName] = useState(stored?.name ?? '');
  const [selection, setSelection] = useState<GroupSelection>('SINGLE');
  const [fallback, setFallback] = useState(stored ? defaultProductValue(stored) : '');
  const [problems, setProblems] = useState<string[]>([]);
  const choices = stored ? defaultProductChoices(products, stored) : [];
  const refused = new Set([
    ...problems,
    ...(mutation.error instanceof ApiError && mutation.error.code === 'PRODUCT_GROUP_KEY_TAKEN'
      ? ['key']
      : invalidFields(mutation.error)),
  ]);
  const invalid = (field: string) => refused.has(field) || undefined;

  const changes = (group: CatalogGroup): GroupEditInput => {
    const input: GroupEditInput = {};
    if (name.trim() !== group.name) input.name = name.trim();
    if (group.selection === 'SINGLE' && fallback !== defaultProductValue(group)) {
      const chosen = choices.find((one) => one.value === fallback);
      input.defaultProduct = chosen
        ? { productKey: chosen.productKey, priceId: chosen.priceId }
        : null;
    }
    return input;
  };

  const submit = () => {
    create.reset();
    update.reset();
    const found = groupProblems(stored ? undefined : key, name);
    setProblems(found);
    if (found.length) return;
    if (stored) {
      const input = changes(stored);
      if (!Object.keys(input).length) onClose();
      else update.mutate(input, { onSuccess: onClose });
      return;
    }
    create.mutate({ key: key.trim(), name: name.trim(), selection }, { onSuccess: onClose });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={stored ? stored.name : t('groupSheet.newTitle')}
      description={
        stored
          ? t('groupSheet.editLead', {
              key: stored.key,
              selection: t(`groups.selectionsLower.${stored.selection}`),
            })
          : t('groupSheet.newLead')
      }
      submitLabel={t(stored ? 'groupSheet.save' : 'groupSheet.create')}
      pending={mutation.isPending}
      error={mutation.error}
      onSubmit={submit}
    >
      <FormProblem message={problems.length ? t('errors.invalid') : undefined} />
      <div className={stored ? 'contents' : 'grid gap-4 sm:grid-cols-2'}>
        {!stored && (
          <FormRow id="group-key" label={t('groupSheet.key')} description={t('groupSheet.keyHint')}>
            <Input
              id="group-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              className="font-mono"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="plans"
              aria-invalid={invalid('key')}
            />
          </FormRow>
        )}
        <FormRow id="group-name" label={t('groupSheet.name')}>
          <Input
            id="group-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={PRODUCT_NAME_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={invalid('name')}
          />
        </FormRow>
      </div>
      {!stored && (
        <div className="flex flex-col gap-2">
          <p id="group-selection" className="text-sm font-medium">
            {t('groupSheet.selection')}
          </p>
          <ChoiceboxGroup
            labelledby="group-selection"
            value={selection}
            onValueChange={(value) => setSelection(value as GroupSelection)}
            className="flex-col"
          >
            {GROUP_SELECTIONS.map((one) => (
              <Choicebox
                key={one}
                value={one}
                indicator
                description={t(`groupSheet.selectionLeads.${one}`)}
              >
                {t(`groups.selections.${one}`)}
              </Choicebox>
            ))}
          </ChoiceboxGroup>
          <p className="text-xs text-foreground-secondary">{t('groupSheet.selectionHint')}</p>
          <p className="text-xs text-foreground-secondary">{t('groupSheet.defaultLater')}</p>
        </div>
      )}
      {stored?.selection === 'SINGLE' && (
        <FormRow
          id="group-default"
          label={t('groups.defaultProduct')}
          description={t(choices.length ? 'groupSheet.defaultHint' : 'groupSheet.noChoice')}
        >
          <NativeSelect
            id="group-default"
            className="w-full"
            value={fallback}
            disabled={!choices.length}
            onChange={(event) => setFallback(event.target.value)}
            aria-invalid={invalid('defaultProduct')}
          >
            <NativeSelectOption value="">{t('groupSheet.noDefault')}</NativeSelectOption>
            {choices.map((one) => (
              <NativeSelectOption key={one.value} value={one.value}>
                {`${one.productName} · ${format.price(one.price)}`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
      )}
    </FormSheet>
  );
}
