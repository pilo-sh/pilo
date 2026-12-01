import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { useCan } from '@/lib/roles';
import { EmailTemplateEditor } from './EmailTemplateEditor';
import { EMAIL_TEMPLATE_FORM_ID as FORM_ID } from './emails.constants';
import {
  useEmailTemplate,
  useEmailTemplates,
  useResetEmailTemplate,
  useSaveEmailTemplate,
} from './emails.queries';
import {
  invalidRequest,
  languageName,
  sortLocales,
  templateContent,
  unknownVariables,
} from './emails.rules';
import type { EmailTemplate, EmailTemplateContent } from './emails.types';

// One email template in one language. Owners and admins save it as the instance's own, or reset
// it to the built-in text; a language reset that has no built-in text (one the instance added)
// has no template left: the page goes back to the list.
export function EmailTemplatePage() {
  const { t } = useI18n();
  const { type = '', locale = '' } = useParams();
  const query = useEmailTemplate(type, locale);
  if (query.isError && query.data && isGone(query.error)) {
    return <Navigate to={routePath('emailTemplates')} replace />;
  }
  return (
    <QueryState
      query={query}
      loading={<Page title={t('emailTemplates.title')} back={backLink(t)} />}
    >
      {(template) => <TemplateScreen key={`${type}:${locale}`} template={template} />}
    </QueryState>
  );
}

function backLink(t: (key: string) => string) {
  return { to: routePath('emailTemplates'), label: t('emailTemplates.title') };
}

function TemplateScreen({ template }: { template: EmailTemplate }) {
  const { t, locale: consoleLocale } = useI18n();
  const navigate = useNavigate();
  const editable = useCan('write');
  const list = useEmailTemplates();
  const save = useSaveEmailTemplate(template.type, template.locale);
  const reset = useResetEmailTemplate(template.type, template.locale);

  // The form follows the template the API answers (after a save or a reset).
  const [seen, setSeen] = useState(template);
  const [form, setForm] = useState<EmailTemplateContent>(() => templateContent(template));
  if (seen !== template) {
    setSeen(template);
    setForm(templateContent(template));
  }
  const [refusal, setRefusal] = useState<unknown>();
  const [unknown, setUnknown] = useState<string[]>([]);
  const [done, setDone] = useState<'saved' | 'resetDone'>();
  const [confirming, setConfirming] = useState(false);

  const dirty =
    form.subject !== template.subject || form.html !== template.html || form.text !== template.text;
  const error = refusal ?? save.error ?? reset.error;
  const name = t(`emailTemplates.types.${template.type}.name`);
  const language = (code: string) => languageName(code, consoleLocale);
  // The languages this email exists in, the current one included.
  const locales = sortLocales([
    ...(list.data ?? []).filter((one) => one.type === template.type).map((one) => one.locale),
    template.locale,
  ]);

  const submit = () => {
    if (!editable || save.isPending) return;
    setDone(undefined);
    setUnknown([]);
    const content = { subject: form.subject.trim(), html: form.html, text: form.text };
    const missing = (['subject', 'html', 'text'] as const).filter((part) => !content[part].trim());
    if (missing.length) {
      setRefusal(invalidRequest([...missing]));
      return;
    }
    const outside = unknownVariables(content, template.variables);
    if (outside.length) {
      setRefusal(undefined);
      setUnknown(outside);
      return;
    }
    setRefusal(undefined);
    save.mutate(content, { onSuccess: () => setDone('saved') });
  };

  const confirmReset = () => {
    setDone(undefined);
    setRefusal(undefined);
    setUnknown([]);
    save.reset();
    reset.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        setDone('resetDone');
      },
    });
  };

  return (
    <Page
      back={backLink(t)}
      title={
        <span className="flex flex-wrap items-center gap-2.5">
          {name}
          <StatusBadge tone={template.customized ? 'info' : 'neutral'}>
            {t(template.customized ? 'emailTemplates.customized' : 'emailTemplates.builtIn')}
          </StatusBadge>
        </span>
      }
      meta={<span className="font-mono text-xs text-foreground-secondary">{template.type}</span>}
      actions={
        <>
          <NativeSelect
            aria-label={t('emailTemplate.language')}
            className="w-40"
            value={template.locale}
            onChange={(event) =>
              void navigate(
                routePath('emailTemplate', { type: template.type, locale: event.target.value }),
              )
            }
          >
            {locales.map((code) => (
              <NativeSelectOption key={code} value={code}>
                {language(code)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {editable && (
            <>
              {template.customized && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={reset.isPending}
                  onClick={() => setConfirming(true)}
                >
                  {t('emailTemplate.reset')}
                </Button>
              )}
              <Button type="submit" form={FORM_ID} disabled={save.isPending || !dirty}>
                {save.isPending ? t('patterns.saving') : t('emailTemplate.save')}
              </Button>
            </>
          )}
        </>
      }
    >
      <div aria-live="polite" className="empty:hidden">
        {done && (
          <Alert variant="success">
            <CircleCheck aria-hidden="true" />
            <AlertTitle>{t(`emailTemplate.${done}`)}</AlertTitle>
          </Alert>
        )}
      </div>
      {unknown.length > 0 && (
        <ErrorAlertText
          text={t('emailTemplate.unknown', {
            unknown: unknown.map((one) => `{{${one}}}`).join(', '),
          })}
        />
      )}
      {error && !confirming ? <ErrorAlert error={error} /> : null}
      <EmailTemplateEditor
        id={FORM_ID}
        template={template}
        form={form}
        onChange={(next) => {
          setForm(next);
          setDone(undefined);
        }}
        onSubmit={submit}
        editable={editable}
        refused={invalidFields(error)}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('emailTemplate.resetConfirm.title')}
        description={t('emailTemplate.resetConfirm.lead', { language: language(template.locale) })}
        confirmLabel={t('emailTemplate.reset')}
        destructive
        pending={reset.isPending}
        error={reset.error}
        onConfirm={confirmReset}
      />
    </Page>
  );
}

// A refusal worded here rather than by an error code.
function ErrorAlertText({ text }: { text: string }) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{text}</AlertTitle>
    </Alert>
  );
}

// A template the API no longer has: reset in a language without a built-in text.
function isGone(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
