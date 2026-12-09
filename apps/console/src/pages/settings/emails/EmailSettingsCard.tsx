import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@shadcnstack/react/components/card';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { useI18n } from '@/i18n/i18n';
import { invalidFields, refusedDestinations } from '@/lib/errors';
import { EMAIL_LOCALES, SMTP_ENCRYPTIONS } from './emails.constants';
import { useSaveEmailSettings } from './emails.queries';
import {
  invalidRequest,
  languageName,
  portFor,
  settingsForm,
  settingsInput,
  settingsProblems,
} from './emails.rules';
import type { EmailSettings, EmailSettingsForm, SmtpEncryption } from './emails.types';

// The SMTP server and the sender, one card saved by the Save in its footer. The password
// is never read back: left empty it keeps the stored one, and without a username the server is
// used without one. Cancel shows once the settings exist.
export function EmailSettingsCard({
  settings,
  onDone,
}: {
  settings: EmailSettings;
  onDone: () => void;
}) {
  const { t, locale } = useI18n();
  const save = useSaveEmailSettings();
  const [form, setForm] = useState<EmailSettingsForm>(() => settingsForm(settings));
  const [refusal, setRefusal] = useState<unknown>();
  const refused = invalidFields(refusal ?? save.error);
  const invalid = (field: string) => refused.includes(field) || undefined;
  // A server the API may not connect to (a private address, another port): said under the field.
  const unreachable = refusedDestinations(refusal ? undefined : save.error);
  const refusedHere = (field: 'smtpHost' | 'smtpPort') =>
    unreachable.includes(field) ? t(`emails.smtp.refused.${field}`) : undefined;
  const set = (patch: Partial<EmailSettingsForm>) =>
    setForm((current) => ({ ...current, ...patch }));

  // The stored language stays a choice even when the built-in emails are not written in it.
  const languages = [...new Set([...EMAIL_LOCALES, form.defaultLocale])];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;
    const input = settingsInput(form);
    const missing = settingsProblems(input);
    if (missing.length) {
      setRefusal(invalidRequest(missing));
      return;
    }
    setRefusal(undefined);
    save.mutate(input, {
      onSuccess: () => {
        set({ password: '' });
        onDone();
      },
    });
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {(refusal ?? save.error) ? <ErrorAlert error={refusal ?? save.error} /> : null}
      <Card>
        <CardHeader>
          <CardTitle>{t('emails.smtp.title')}</CardTitle>
          <CardDescription>{t('emails.smtp.lead')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_7.5rem]">
            <FormRow id="smtp-host" label={t('emails.smtp.host')} error={refusedHere('smtpHost')}>
              <Input
                id="smtp-host"
                value={form.host}
                onChange={(event) => set({ host: event.target.value })}
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                required
                placeholder="smtp.example.com"
                aria-invalid={invalid('smtpHost')}
              />
            </FormRow>
            <FormRow id="smtp-port" label={t('emails.smtp.port')} error={refusedHere('smtpPort')}>
              <Input
                id="smtp-port"
                value={form.port}
                onChange={(event) => set({ port: event.target.value })}
                inputMode="numeric"
                className="font-mono"
                autoComplete="off"
                required
                aria-invalid={invalid('smtpPort')}
              />
            </FormRow>
          </div>
          <FormRow
            id="smtp-encryption"
            label={t('emails.smtp.encryption')}
            description={t(`emails.smtp.encryptionHints.${form.encryption}`)}
          >
            <NativeSelect
              id="smtp-encryption"
              className="w-full"
              value={form.encryption}
              onChange={(event) => {
                const encryption = event.target.value as SmtpEncryption;
                set({ encryption, port: portFor(form, encryption) });
              }}
              aria-invalid={invalid('smtpSecure')}
            >
              {SMTP_ENCRYPTIONS.map((encryption) => (
                <NativeSelectOption key={encryption} value={encryption}>
                  {t(`emails.smtp.encryptions.${encryption}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormRow>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormRow id="smtp-username" label={t('emails.smtp.username')}>
              <Input
                id="smtp-username"
                value={form.username}
                onChange={(event) => set({ username: event.target.value })}
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid('smtpUsername')}
              />
            </FormRow>
            <FormRow
              id="smtp-password"
              label={t('emails.smtp.password')}
              description={t('emails.smtp.passwordHint')}
            >
              <Input
                id="smtp-password"
                type="password"
                value={form.password}
                onChange={(event) => set({ password: event.target.value })}
                autoComplete="new-password"
                disabled={!form.username.trim()}
                placeholder={t(
                  settings.smtpPasswordSet
                    ? 'emails.smtp.passwordStored'
                    : 'emails.smtp.passwordEmpty',
                )}
                aria-invalid={invalid('smtpPassword')}
              />
            </FormRow>
          </div>
        </CardContent>
        <CardContent className="flex flex-col gap-4 border-t border-border pt-5">
          <h4 className="text-sm font-semibold">{t('emails.sender.title')}</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormRow id="email-from-address" label={t('emails.sender.address')}>
              <Input
                id="email-from-address"
                type="email"
                value={form.fromAddress}
                onChange={(event) => set({ fromAddress: event.target.value })}
                autoComplete="off"
                spellCheck={false}
                required
                aria-invalid={invalid('fromAddress')}
              />
            </FormRow>
            <FormRow id="email-from-name" label={t('emails.sender.name')}>
              <Input
                id="email-from-name"
                value={form.fromName}
                onChange={(event) => set({ fromName: event.target.value })}
                autoComplete="off"
                aria-invalid={invalid('fromName')}
              />
            </FormRow>
          </div>
          <FormRow id="email-default-locale" label={t('emails.sender.locale')}>
            <NativeSelect
              id="email-default-locale"
              className="w-full"
              value={form.defaultLocale}
              onChange={(event) => set({ defaultLocale: event.target.value })}
              aria-invalid={invalid('defaultLocale')}
            >
              {languages.map((code) => (
                <NativeSelectOption key={code} value={code}>
                  {languageName(code, locale)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormRow>
        </CardContent>
        <CardFooter className="justify-end gap-2 border-t border-border">
          {settings.configured && (
            <Button type="button" variant="outline" size="sm" onClick={onDone}>
              {t('emails.cancel')}
            </Button>
          )}
          <Button type="submit" size="sm" disabled={save.isPending}>
            {save.isPending ? t('patterns.saving') : t('emails.save')}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
