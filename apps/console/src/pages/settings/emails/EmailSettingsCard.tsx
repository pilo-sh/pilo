import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { Separator } from '@shadcnstack/react/components/separator';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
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

// The SMTP server and the sender, saved together. The password is never read back: left empty it
// keeps the stored one, and without a username the server is used without one. Cancel shows once
// the settings exist.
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
  const set = (patch: Partial<EmailSettingsForm>) =>
    setForm((current) => ({ ...current, ...patch }));

  // The stored language stays a choice even when the built-in emails are not written in it.
  const languages = [...new Set([...EMAIL_LOCALES, form.defaultLocale])];

  const submit = () => {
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
    <SettingsCard
      title={t('emails.smtp.title')}
      description={t('emails.smtp.lead')}
      onSubmit={submit}
      pending={save.isPending}
      error={refusal ?? save.error}
      submitLabel={t('emails.save')}
      actions={
        settings.configured ? (
          <Button type="button" variant="outline" size="sm" onClick={onDone}>
            {t('emails.cancel')}
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-5 sm:grid-cols-[1fr_8rem]">
        <FormRow id="smtp-host" label={t('emails.smtp.host')}>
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
        <FormRow id="smtp-port" label={t('emails.smtp.port')}>
          <Input
            id="smtp-port"
            value={form.port}
            onChange={(event) => set({ port: event.target.value })}
            inputMode="numeric"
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
      <div className="grid gap-5 sm:grid-cols-2">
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
              settings.smtpPasswordSet ? 'emails.smtp.passwordStored' : 'emails.smtp.passwordEmpty',
            )}
            aria-invalid={invalid('smtpPassword')}
          />
        </FormRow>
      </div>

      <Separator />
      <h3 className="text-sm font-semibold">{t('emails.sender.title')}</h3>
      <div className="grid gap-5 sm:grid-cols-2">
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
          className="w-full sm:w-72"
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
    </SettingsCard>
  );
}
