import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { useState } from 'react';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { SIGN_UP_ACCESSES } from './identity.constants';
import { useSaveIdentitySettings } from './identity.queries';
import type { IdentitySettings, SignUpAccess } from './identity.types';

// The access a new account gets: open at once, or a waitlist an admin lets people out of.
export function SignUpAccessCard({
  settings,
  editable,
}: {
  settings: IdentitySettings;
  editable: boolean;
}) {
  const { t } = useI18n();
  const save = useSaveIdentitySettings();
  const [access, setAccess] = useState<SignUpAccess>(settings.signUpAccess);
  const dirty = access !== settings.signUpAccess;

  return (
    <SettingsCard
      title={t('identity.access.title')}
      description={t('identity.access.lead')}
      onSubmit={editable ? () => save.mutate({ signUpAccess: access }) : undefined}
      dirty={dirty}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
    >
      <ChoiceboxGroup
        label={t('identity.access.title')}
        value={access}
        onValueChange={(value) => setAccess(value as SignUpAccess)}
        disabled={!editable || save.isPending}
        className="grid gap-2 sm:grid-cols-2"
      >
        {SIGN_UP_ACCESSES.map((option) => (
          <Choicebox
            key={option}
            value={option}
            indicator
            description={t(`identity.access.options.${option}.lead`)}
          >
            {t(`identity.access.options.${option}.label`)}
          </Choicebox>
        ))}
      </ChoiceboxGroup>
    </SettingsCard>
  );
}
