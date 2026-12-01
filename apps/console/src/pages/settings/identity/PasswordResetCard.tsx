import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { RESET_TOKEN_PLACEHOLDER, RESET_URL_PLACEHOLDER } from './identity.constants';
import { validResetUrl } from './identity.providers';
import { useSaveIdentitySettings } from './identity.queries';
import type { IdentitySettings } from './identity.types';

// The page of the product where a person chooses a new password: reset emails link to it, with
// the token where `{token}` is. Empty, « Forgot password » is off.
export function PasswordResetCard({
  settings,
  editable,
}: {
  settings: IdentitySettings;
  editable: boolean;
}) {
  const { t } = useI18n();
  const save = useSaveIdentitySettings();
  const stored = settings.passwordResetUrlTemplate ?? '';
  const [address, setAddress] = useState(stored);
  const [wrong, setWrong] = useState(false);
  const value = address.trim();
  const dirty = value !== stored;
  const refused = wrong || invalidFields(save.error).includes('passwordResetUrlTemplate');

  const submit = () => {
    if (value !== '' && !validResetUrl(value)) {
      setWrong(true);
      return;
    }
    save.mutate({ signUpAccess: settings.signUpAccess, passwordResetUrlTemplate: value || null });
  };

  return (
    <SettingsCard
      title={t('identity.reset.title')}
      description={t('identity.reset.lead')}
      actions={
        <StatusBadge tone={settings.passwordResetUrlTemplate ? 'success' : 'warning'}>
          {t(settings.passwordResetUrlTemplate ? 'identity.reset.on' : 'identity.reset.off')}
        </StatusBadge>
      }
      onSubmit={editable ? submit : undefined}
      dirty={dirty}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
    >
      <FormRow
        id="password-reset-address"
        label={t('identity.reset.address')}
        description={t('identity.reset.hint', { token: RESET_TOKEN_PLACEHOLDER })}
        error={
          refused ? t('identity.reset.invalid', { token: RESET_TOKEN_PLACEHOLDER }) : undefined
        }
      >
        <Input
          id="password-reset-address"
          type="url"
          className="font-mono"
          autoComplete="off"
          spellCheck={false}
          placeholder={RESET_URL_PLACEHOLDER}
          readOnly={!editable}
          value={address}
          onChange={(event) => {
            setAddress(event.target.value);
            setWrong(false);
          }}
          aria-invalid={refused || undefined}
        />
      </FormRow>
    </SettingsCard>
  );
}
