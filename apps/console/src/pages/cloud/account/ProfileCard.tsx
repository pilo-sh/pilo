import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import type { PlatformAccount } from '@/platform/platform.types';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { AccountCard } from './AccountCard';
import { useUpdateAccount } from './account.queries';

// The developer's first name; the email has its own part.
export function ProfileCard({ account }: { account: PlatformAccount }) {
  const { t } = useI18n();
  const update = useUpdateAccount();
  const [firstName, setFirstName] = useState(account.firstName);
  const name = firstName.trim();

  return (
    <AccountCard
      title={t('cloud.account.profile.title')}
      lead={t('cloud.account.profile.lead')}
      submit={t('cloud.account.profile.save')}
      status={update.isSuccess && name === account.firstName && t('cloud.account.profile.saved')}
      pending={update.isPending}
      disabled={!name || name === account.firstName}
      onSubmit={() => update.mutate({ firstName: name })}
    >
      <PlatformFailureAlert error={update.error} />
      <FormRow id="account-first-name" label={t('cloud.account.profile.firstName')}>
        <Input
          id="account-first-name"
          autoComplete="given-name"
          required
          value={firstName}
          onChange={(event) => setFirstName(event.target.value)}
        />
      </FormRow>
    </AccountCard>
  );
}
