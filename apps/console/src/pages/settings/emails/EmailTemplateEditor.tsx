import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@shadcnstack/react/components/card';
import { Input } from '@shadcnstack/react/components/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shadcnstack/react/components/tabs';
import { Textarea } from '@shadcnstack/react/components/textarea';
import { useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { EMAIL_TEMPLATE_VIEWS } from './emails.constants';
import { languageName, placeholder, previewDocument } from './emails.rules';
import type {
  EmailTemplate,
  EmailTemplateContent,
  EmailTemplatePart,
  EmailTemplateView,
} from './emails.types';

// One email in one language: its subject, its HTML and its plain text (both are sent), and a
// preview of the HTML with sample values. A variable is inserted where the cursor was, in the
// subject or the body last typed in. A read-only admin reads it.
export function EmailTemplateEditor({
  id,
  template,
  form,
  onChange,
  onSubmit,
  editable,
  refused,
}: {
  id: string;
  template: EmailTemplate;
  form: EmailTemplateContent;
  onChange: (form: EmailTemplateContent) => void;
  onSubmit: () => void;
  editable: boolean;
  refused: readonly string[];
}) {
  const { t, locale } = useI18n();
  const [view, setView] = useState<EmailTemplateView>('html');
  const fields = useRef<Partial<Record<EmailTemplatePart, HTMLInputElement | HTMLTextAreaElement>>>(
    {},
  );
  const last = useRef<EmailTemplatePart | undefined>(undefined);
  // Where the cursor goes once an inserted variable is drawn.
  const [caret, setCaret] = useState<{ part: EmailTemplatePart; at: number }>();
  useLayoutEffect(() => {
    if (!caret) return;
    const element = fields.current[caret.part];
    if (element?.isConnected) {
      element.focus();
      element.setSelectionRange(caret.at, caret.at);
    }
  }, [caret]);

  const invalid = (part: string) => refused.includes(part) || undefined;
  const bind = (part: EmailTemplatePart) => ({
    ref: (element: HTMLInputElement | HTMLTextAreaElement | null) => {
      if (element) fields.current[part] = element;
      else delete fields.current[part];
    },
    value: form[part],
    readOnly: !editable,
    onFocus: () => {
      last.current = part;
    },
    'aria-invalid': invalid(part),
  });

  const insert = (variable: string) => {
    // A body hidden behind another view does not take it: the one shown does.
    const shown = (part: EmailTemplatePart) => part === 'subject' || part === view;
    const lastPart = last.current && shown(last.current) ? last.current : undefined;
    const part: EmailTemplatePart = lastPart ?? (view === 'text' ? 'text' : 'html');
    const element = lastPart ? fields.current[lastPart] : undefined;
    const text = placeholder(variable);
    const value = form[part];
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    onChange({ ...form, [part]: `${value.slice(0, start)}${text}${value.slice(end)}` });
    if (part !== 'subject' && view === 'preview') setView(part);
    last.current = part;
    setCaret({ part, at: start + text.length });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form
      id={id}
      noValidate
      onSubmit={submit}
      className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_17.5rem] lg:items-start"
    >
      <div className="flex min-w-0 flex-col gap-5">
        <FormRow id="email-template-subject" label={t('emailTemplate.subject')}>
          <Input
            id="email-template-subject"
            autoComplete="off"
            {...bind('subject')}
            onChange={(event) => onChange({ ...form, subject: event.target.value })}
          />
        </FormRow>
        <Tabs value={view} onValueChange={(value) => setView(value as EmailTemplateView)}>
          <TabsList aria-label={t('emailTemplate.body')}>
            {EMAIL_TEMPLATE_VIEWS.map((one) => (
              <TabsTrigger key={one} value={one}>
                {t(`emailTemplate.views.${one}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {(['html', 'text'] as const).map((part) => (
            <TabsContent key={part} value={part}>
              <Textarea
                {...bind(part)}
                aria-label={t(`emailTemplate.views.${part}`)}
                spellCheck={false}
                className="min-h-75 resize-y font-mono text-xs leading-relaxed"
                onChange={(event) => onChange({ ...form, [part]: event.target.value })}
              />
            </TabsContent>
          ))}
          <TabsContent value="preview">
            <div className="rounded-card border border-border bg-muted p-4">
              <iframe
                title={t('emailTemplate.views.preview')}
                srcDoc={previewDocument(form.html)}
                sandbox=""
                className="mx-auto block h-75 w-full max-w-130 rounded-md border border-border"
              />
            </div>
          </TabsContent>
        </Tabs>
        <div className="flex flex-col gap-1 text-xs text-foreground-secondary">
          <p>{t('emailTemplate.both')}</p>
          {view === 'preview' && <p>{t('emailTemplate.previewNote')}</p>}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('emailTemplate.variables')}</CardTitle>
          <CardDescription>
            {t(editable ? 'emailTemplate.variablesLead' : 'emailTemplate.variablesReadOnly')}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ul className="flex flex-col gap-3">
            {template.variables.map((variable) => (
              <li key={variable} className="flex flex-col gap-1">
                {editable ? (
                  <button
                    type="button"
                    className="w-fit rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs focus-ring hover:bg-accent"
                    onClick={() => insert(variable)}
                  >
                    {placeholder(variable)}
                  </button>
                ) : (
                  <code className="w-fit rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs">
                    {placeholder(variable)}
                  </code>
                )}
                <span className="text-xs text-foreground-secondary">
                  {t(`emailTemplate.variableHints.${variable}`)}
                </span>
              </li>
            ))}
          </ul>
          <p className="border-t border-border pt-3 text-xs text-foreground-secondary">
            {t('emailTemplate.fallback', { language: languageName(template.locale, locale) })}
          </p>
        </CardContent>
      </Card>
    </form>
  );
}
