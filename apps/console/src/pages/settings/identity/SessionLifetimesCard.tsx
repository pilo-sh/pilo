import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { SESSION_LIFETIME_MAX_DAYS } from './identity.constants';
import { useSaveIdentitySettings } from './identity.queries';
import {
  lifetimesForm,
  longestExtension,
  readLifetimes,
  sameLifetimes,
  shortensSessions,
} from './identity.sessions';
import type {
  IdentitySettings,
  SessionLifetimeField,
  SessionLifetimes,
  SessionLifetimesForm,
} from './identity.types';

// How long a customer's session lasts (ADR-028 § 5). The lifetimes apply to the open sessions at
// their next request: shortening them asks first, since the sessions past them end.
export function SessionLifetimesCard({
  settings,
  editable,
}: {
  settings: IdentitySettings;
  editable: boolean;
}) {
  const { t } = useI18n();
  const save = useSaveIdentitySettings();
  const stored = settings.sessions;
  const [form, setForm] = useState<SessionLifetimesForm>(() => lifetimesForm(stored));
  const [wrong, setWrong] = useState<readonly SessionLifetimeField[]>([]);
  const [pending, setPending] = useState<SessionLifetimes | null>(null);
  const reading = readLifetimes(form);
  const dirty = !reading.ok || !sameLifetimes(reading.lifetimes, stored);
  const idle = Number(form.idleDays.trim()) || null;

  const send = (lifetimes: SessionLifetimes) =>
    save.mutate(
      { signUpAccess: settings.signUpAccess, sessions: lifetimes },
      { onSuccess: () => setPending(null) },
    );

  const submit = () => {
    if (!reading.ok) {
      setWrong(reading.fields);
      return;
    }
    if (shortensSessions(stored, reading.lifetimes)) {
      save.reset();
      setPending(reading.lifetimes);
      return;
    }
    send(reading.lifetimes);
  };

  const field = (name: SessionLifetimeField) => ({
    id: `session-${name}`,
    type: 'number' as const,
    inputMode: 'numeric' as const,
    min: 1,
    className: 'w-28',
    readOnly: !editable,
    value: form[name],
    onChange: (event: { target: { value: string } }) => {
      setForm((current) => ({ ...current, [name]: event.target.value }));
      setWrong((current) => current.filter((one) => one !== name));
    },
    'aria-invalid': wrong.includes(name) || undefined,
  });

  return (
    <SettingsCard
      title={t('identity.sessions.title')}
      description={t('identity.sessions.lead')}
      onSubmit={editable ? submit : undefined}
      dirty={dirty}
      pending={save.isPending}
      error={pending ? undefined : save.error}
      saved={save.isSuccess}
    >
      <FormRow
        id="session-idleDays"
        label={t('identity.sessions.idle')}
        description={t('identity.sessions.idleHint')}
        error={
          wrong.includes('idleDays')
            ? t('identity.sessions.idleInvalid', { max: SESSION_LIFETIME_MAX_DAYS })
            : undefined
        }
      >
        <Input {...field('idleDays')} max={SESSION_LIFETIME_MAX_DAYS} />
      </FormRow>
      <FormRow
        id="session-maxDays"
        label={t('identity.sessions.max')}
        description={t('identity.sessions.maxHint')}
        error={
          wrong.includes('maxDays')
            ? t('identity.sessions.maxInvalid', { max: SESSION_LIFETIME_MAX_DAYS })
            : undefined
        }
      >
        <Input
          {...field('maxDays')}
          max={SESSION_LIFETIME_MAX_DAYS}
          placeholder={t('identity.sessions.noLimit')}
        />
      </FormRow>
      <FormRow
        id="session-extendAfterHours"
        label={t('identity.sessions.extend')}
        description={t('identity.sessions.extendHint')}
        error={
          wrong.includes('extendAfterHours')
            ? t('identity.sessions.extendInvalid', { max: longestExtension(idle) })
            : undefined
        }
      >
        <Input {...field('extendAfterHours')} max={longestExtension(idle)} />
      </FormRow>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title={t('identity.sessions.confirmTitle')}
        description={t('identity.sessions.confirmBody')}
        confirmLabel={t('identity.sessions.confirm')}
        pending={save.isPending}
        error={pending ? save.error : undefined}
        onConfirm={() => {
          if (pending) send(pending);
        }}
      />
    </SettingsCard>
  );
}
