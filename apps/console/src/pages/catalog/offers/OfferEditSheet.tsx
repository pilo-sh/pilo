import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { FactList, FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { FormProblem } from '../CatalogParts';
import { OFFER_NAME_MAX_LENGTH } from '../catalog.constants';
import { offerNameProblem } from '../catalog.forms';
import { useGroups, useUpdateOffer } from '../catalog.queries';
import type { CatalogOffer, OfferEditInput } from '../catalog.types';

// Changing an offer, over its page: its internal name, and its group while it was never sold
// (OFFER_IN_USE otherwise). Its key and kind never change; what it gives changes with a new
// revision. Only what changed is sent.
export function OfferEditSheet({
  offer,
  open,
  onClose,
}: {
  offer: CatalogOffer;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const groups = useGroups();
  const update = useUpdateOffer(offer.key);
  const [name, setName] = useState(offer.name);
  const [group, setGroup] = useState(offer.group ?? '');
  const [nameRefused, setNameRefused] = useState(false);
  const refused =
    update.error instanceof ApiError && update.error.code === 'OFFER_IN_USE'
      ? ['groupKey']
      : invalidFields(update.error);

  const submit = () => {
    update.reset();
    const refusedName = offerNameProblem(name);
    setNameRefused(refusedName);
    if (refusedName) return;
    const input: OfferEditInput = {};
    if (name.trim() !== offer.name) input.name = name.trim();
    if ((group || null) !== offer.group) input.groupKey = group || null;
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
      title={t('offerEdit.title', { name: offer.name })}
      description={t('offerEdit.lead')}
      submitLabel={t('offerEdit.save')}
      pending={update.isPending}
      error={update.error}
      onSubmit={submit}
    >
      <FormProblem message={nameRefused ? t('errors.invalid') : undefined} />
      <FactList
        items={[
          { label: t('offerNew.key'), value: <span className="font-mono">{offer.key}</span> },
          { label: t('offerNew.kind'), value: t(`offers.kinds.${offer.kind}`) },
        ]}
      />
      <FormRow id="offer-edit-name" label={t('offerNew.name')} description={t('offerNew.nameHint')}>
        <Input
          id="offer-edit-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={OFFER_NAME_MAX_LENGTH}
          autoComplete="off"
          aria-invalid={nameRefused || refused.includes('name') || undefined}
        />
      </FormRow>
      <FormRow
        id="offer-edit-group"
        label={t('offerNew.group')}
        description={t('offerNew.groupHint')}
      >
        <NativeSelect
          id="offer-edit-group"
          className="w-full"
          value={group}
          onChange={(event) => setGroup(event.target.value)}
          aria-invalid={refused.includes('groupKey') || undefined}
        >
          <NativeSelectOption value="">{t('offerNew.noGroup')}</NativeSelectOption>
          {(groups.data ?? []).map((one) => (
            <NativeSelectOption key={one.key} value={one.key}>
              {t(`offerNew.selections.${one.selection}`, { name: one.name })}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
    </FormSheet>
  );
}
