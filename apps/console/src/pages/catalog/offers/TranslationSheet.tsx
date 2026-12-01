import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { Textarea } from '@shadcnstack/react/components/textarea';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { FormProblem } from '../CatalogParts';
import {
  DESCRIPTION_MAX_LENGTH,
  MAX_HIGHLIGHTS,
  REVISION_QUERY_PARAM,
  SHORT_DESCRIPTION_MAX_LENGTH,
  TRANSLATION_NAME_MAX_LENGTH,
} from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { translationForm, translationInput, translationProblems } from '../catalog.forms';
import { useRemoveTranslation, useSaveTranslation } from '../catalog.queries';
import type { CatalogOffer, TranslationForm } from '../catalog.types';

// Writing how a revision is described in one language, over the translations: the name customers
// read, a short description, a longer one and highlights (one per line). Editorial: a correction
// needs no new revision. An existing translation may be removed, once confirmed; customers then
// see the internal name. The revision and language are in the address; an unknown revision goes
// back to the translations.
export function TranslationSheet({ offer }: { offer: CatalogOffer }) {
  const navigate = useNavigate();
  const format = useCatalogFormat();
  const params = useParams();
  const number = Number(params.revision);
  const code = params.locale ?? '';
  const revision = offer.revisions.find((one) => one.number === number);
  const back = `${routePath('offerTranslations', { offer: offer.key })}?${REVISION_QUERY_PARAM}=${revision?.number ?? offer.currentRevision}`;
  const leave = () => void navigate(back);

  useEffect(() => {
    if (!revision) void navigate(back, { replace: true });
  }, [revision, back, navigate]);

  if (!revision) return null;
  return (
    <TranslationEditor
      key={`${revision.number}:${code}`}
      offer={offer}
      revision={revision.number}
      code={code}
      onClose={leave}
      language={format.language(code)}
    />
  );
}

function TranslationEditor({
  offer,
  revision,
  code,
  language,
  onClose,
}: {
  offer: CatalogOffer;
  revision: number;
  code: string;
  language: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const save = useSaveTranslation(offer.key);
  const remove = useRemoveTranslation(offer.key);
  const stored = offer.revisions
    .find((one) => one.number === revision)
    ?.translations.find((one) => one.locale === code);
  const [form, setForm] = useState<TranslationForm>(() => translationForm(stored, offer.name));
  const [problems, setProblems] = useState<string[]>([]);
  const [removing, setRemoving] = useState(false);
  const refused = new Set([...problems, ...invalidFields(save.error)]);
  const invalid = (field: string) => refused.has(field) || undefined;
  const set = (patch: Partial<TranslationForm>) => setForm((current) => ({ ...current, ...patch }));

  const submit = () => {
    save.reset();
    const input = translationInput(form);
    const found = translationProblems(input);
    setProblems(found);
    if (found.length) return;
    save.mutate({ revision, locale: code, input }, { onSuccess: onClose });
  };

  return (
    <>
      <FormSheet
        open
        onOpenChange={(value) => !value && onClose()}
        title={t(stored ? 'translationEdit.editTitle' : 'translationEdit.newTitle', { language })}
        description={t('translationEdit.lead', { name: offer.name, number: revision })}
        submitLabel={t('translationEdit.save')}
        pending={save.isPending}
        error={save.error}
        onSubmit={submit}
      >
        <FormProblem
          message={
            problems.length ? t('translationEdit.invalid', { max: MAX_HIGHLIGHTS }) : undefined
          }
        />
        <FormRow
          id="translation-name"
          label={t('offerNew.name')}
          description={t('translationEdit.nameHint')}
        >
          <Input
            id="translation-name"
            lang={code}
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            maxLength={TRANSLATION_NAME_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={invalid('name')}
          />
        </FormRow>
        <FormRow
          id="translation-short"
          label={t('offer.translations.shortDescription')}
          description={t('translationEdit.shortHint')}
        >
          <Textarea
            id="translation-short"
            lang={code}
            rows={2}
            value={form.shortDescription}
            onChange={(event) => set({ shortDescription: event.target.value })}
            maxLength={SHORT_DESCRIPTION_MAX_LENGTH}
            aria-invalid={invalid('shortDescription')}
          />
        </FormRow>
        <FormRow
          id="translation-description"
          label={t('translationEdit.description')}
          description={t('translationEdit.descriptionHint')}
        >
          <Textarea
            id="translation-description"
            lang={code}
            rows={5}
            value={form.description}
            onChange={(event) => set({ description: event.target.value })}
            maxLength={DESCRIPTION_MAX_LENGTH}
            aria-invalid={invalid('description')}
          />
        </FormRow>
        <FormRow
          id="translation-highlights"
          label={t('offer.translations.highlights')}
          description={t('translationEdit.highlightsHint', { max: MAX_HIGHLIGHTS })}
        >
          <Textarea
            id="translation-highlights"
            lang={code}
            rows={5}
            value={form.highlights}
            onChange={(event) => set({ highlights: event.target.value })}
            aria-invalid={invalid('highlights')}
          />
        </FormRow>
        {stored && (
          <div className="border-t border-border pt-4">
            <Button
              type="button"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={() => setRemoving(true)}
            >
              {t('translationEdit.remove')}
            </Button>
          </div>
        )}
      </FormSheet>
      <ConfirmDialog
        open={removing}
        onOpenChange={(open) => {
          setRemoving(open);
          if (!open) remove.reset();
        }}
        title={t('translationDelete.title', { language })}
        description={t('translationDelete.lead', { name: offer.name, number: revision })}
        confirmLabel={t('translationEdit.remove')}
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate({ revision, locale: code }, { onSuccess: onClose })}
      />
    </>
  );
}
