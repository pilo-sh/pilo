import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { failureReason } from '@/platform/platform';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { AccountCard } from './AccountCard';
import { useChangeAccountPassword } from './account.queries';

// The current password and a new one. The platform ends the developer's other sessions; this one
// stays open. Its rules for a password are the platform's: a refusal says so. An account without
// a password yet sets one from the sign-in methods' password row (#430).
export function PasswordCard() {
  const { t } = useI18n();
  const change = useChangeAccountPassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const wrong = change.error ? failureReason(change.error) === 'invalid_password' : false;

  return (
    <AccountCard
      title={t('cloud.account.password.title')}
      lead={t('cloud.account.password.lead')}
      submit={t('cloud.account.password.submit')}
      status={change.isSuccess && t('cloud.account.password.saved')}
      pending={change.isPending}
      disabled={!current || !next}
      onSubmit={() =>
        change.mutate(
          { currentPassword: current, newPassword: next },
          {
            onSuccess: () => {
              setCurrent('');
              setNext('');
            },
          },
        )
      }
    >
      <PlatformFailureAlert error={change.error} />
      <FormRow id="account-password-current" label={t('cloud.account.password.current')}>
        <PasswordInput
          id="account-password-current"
          autoComplete="current-password"
          required
          invalid={wrong}
          showLabel={t('form.show')}
          hideLabel={t('form.hide')}
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
      </FormRow>
      <FormRow id="account-password-new" label={t('cloud.account.password.next')}>
        <PasswordInput
          id="account-password-new"
          autoComplete="new-password"
          required
          showLabel={t('form.show')}
          hideLabel={t('form.hide')}
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
      </FormRow>
    </AccountCard>
  );
}
