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
import { OFFER_KINDS, OFFER_NAME_MAX_LENGTH } from '../catalog.constants';
import {
  emptyOfferForm,
  isGrantProblem,
  knownEntitlementTypes,
  offerInput,
  offerProblems,
} from '../catalog.forms';
import { useCreateOffer } from '../catalog.queries';
import type { CatalogGroup, CatalogOffer, OfferForm } from '../catalog.types';
import { GrantsFields } from './GrantRows';

// Creating an offer, over the list: its key and kind (both fixed), its internal name, its group,
// and what its first revision gives. The offer is live once created; its page opens on its
// prices, which come next.
export function OfferSheet({
  open,
  onClose,
  offers,
  groups,
}: {
  open: boolean;
  onClose: () => void;
  offers: readonly CatalogOffer[];
  groups: readonly CatalogGroup[];
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const create = useCreateOffer();
  const [form, setForm] = useState<OfferForm>(emptyOfferForm);
  const [problems, setProblems] = useState<string[]>([]);
  const known = useMemo(() => knownEntitlementTypes(offers), [offers]);

  const apiFields =
    create.error instanceof ApiError && create.error.code === 'OFFER_KEY_TAKEN'
      ? ['key']
      : invalidFields(create.error);
  const refused = [...problems, ...apiFields];
  const invalid = (field: string) => refused.includes(field) || undefined;
  const set = (patch: Partial<OfferForm>) => setForm((current) => ({ ...current, ...patch }));

  const submit = () => {
    create.reset();
    const found = offerProblems(form, known);
    setProblems(found);
    if (found.length) return;
    create.mutate(offerInput(form), {
      onSuccess: (offer) => void navigate(routePath('offerPrices', { offer: offer.key })),
    });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t('offerNew.title')}
      description={t('offerNew.lead')}
      submitLabel={t('offerNew.create')}
      pending={create.isPending}
      error={create.error}
      onSubmit={submit}
      wide
    >
      <FormProblem
        message={
          problems.length
            ? t(problems.some(isGrantProblem) ? 'offerNew.grantsInvalid' : 'errors.invalid')
            : undefined
        }
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormRow id="offer-key" label={t('offerNew.key')} description={t('offerNew.keyHint')}>
          <Input
            id="offer-key"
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
        <FormRow id="offer-name" label={t('offerNew.name')} description={t('offerNew.nameHint')}>
          <Input
            id="offer-name"
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            maxLength={OFFER_NAME_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={invalid('name')}
          />
        </FormRow>
      </div>
      <div className="flex flex-col gap-2">
        <p id="offer-kind" className="text-sm font-medium">
          {t('offerNew.kind')}
        </p>
        <SegmentedChoice
          labelledby="offer-kind"
          value={form.kind}
          onChange={(kind) => set({ kind })}
          options={OFFER_KINDS.map((kind) => ({ value: kind, label: t(`offers.kinds.${kind}`) }))}
          className="w-full"
        />
        <p className="text-xs text-foreground-secondary">{t('offerNew.kindHint')}</p>
      </div>
      <FormRow id="offer-group" label={t('offerNew.group')} description={t('offerNew.groupHint')}>
        <NativeSelect
          id="offer-group"
          className="w-full"
          value={form.group}
          onChange={(event) => set({ group: event.target.value })}
          aria-invalid={invalid('groupKey')}
        >
          <NativeSelectOption value="">{t('offerNew.noGroup')}</NativeSelectOption>
          {groups.map((group) => (
            <NativeSelectOption key={group.key} value={group.key}>
              {t(`offerNew.selections.${group.selection}`, { name: group.name })}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
      <GrantsFields
        value={form}
        onChange={(grants) => set(grants)}
        refused={refused}
        entitlementsLead={t('offerNew.entitlements.lead')}
      />
    </FormSheet>
  );
}
