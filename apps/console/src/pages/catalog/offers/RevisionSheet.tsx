import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { useMemo, useState } from 'react';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { FormProblem } from '../CatalogParts';
import { grantProblems, grantsForm, grantsInput, knownEntitlementTypes } from '../catalog.forms';
import { useOffers, usePublishRevision } from '../catalog.queries';
import { currentRevisionOf, nextRevisionNumber } from '../catalog.rules';
import type { CatalogOffer, GrantsForm } from '../catalog.types';
import { GrantsFields } from './GrantRows';

// Publishing an offer's next revision, over its revisions: it starts from what the current one
// gives. New customers get it at once; existing ones keep theirs until moved. Each revision has
// its own translations: the current one's are copied unless unticked. A copy that fails leaves the
// sheet open, saying how many to add by hand.
export function RevisionSheet({
  offer,
  open,
  onClose,
}: {
  offer: CatalogOffer;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const offers = useOffers();
  const publish = usePublishRevision(offer.key);
  const current = currentRevisionOf(offer);
  const next = nextRevisionNumber(offer);
  const [form, setForm] = useState<GrantsForm>(() => grantsForm(current));
  const [copy, setCopy] = useState(true);
  const [problems, setProblems] = useState<string[]>([]);
  // Published, with translations not copied: the sheet stays open to say so.
  const [published, setPublished] = useState<{ number: number; notCopied: number }>();
  // A key keeps its type across the catalog, this offer's earlier revisions included.
  const known = useMemo(() => knownEntitlementTypes(offers.data ?? [offer]), [offers.data, offer]);
  const refused = [...problems, ...invalidFields(publish.error)];

  const submit = () => {
    publish.reset();
    const found = grantProblems(form, known);
    setProblems(found);
    if (found.length) return;
    publish.mutate(
      { input: grantsInput(form), ...(copy && current ? { copyFrom: current } : {}) },
      {
        onSuccess: ({ revision, notCopied }) => {
          if (notCopied) setPublished({ number: revision.number, notCopied });
          else onClose();
        },
      },
    );
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={t('revisionNew.title', { number: published?.number ?? next })}
      description={t('revisionNew.lead', { name: offer.name, current: offer.currentRevision })}
      submitLabel={published ? t('patterns.close') : t('revisionNew.publish', { number: next })}
      pending={publish.isPending}
      error={publish.error}
      onSubmit={published ? onClose : submit}
      wide
    >
      <FormProblem
        message={
          published
            ? t('revisionNew.notCopied', published.notCopied)
            : problems.length
              ? t('offerNew.grantsInvalid')
              : undefined
        }
      />
      <GrantsFields
        value={form}
        onChange={setForm}
        refused={refused}
        entitlementsLead={t('revisionNew.entitlementsLead')}
      />
      {current && current.translations.length > 0 && (
        <label className="flex items-start gap-2.5 border-t border-border pt-5 text-sm">
          <Checkbox className="mt-0.5" checked={copy} onCheckedChange={setCopy} />
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">
              {t('revisionNew.copy', { number: offer.currentRevision })}
            </span>
            <span className="text-xs text-foreground-secondary">
              {current.translations.map((one) => one.locale).join(' · ')}
            </span>
          </span>
        </label>
      )}
    </FormSheet>
  );
}
