import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import { routePath } from '@/app/routes';
import { FormRow } from '@/components/patterns/FormRow';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { CodeList } from './CodeList';
import {
  REFERRAL_CODE_PLACEHOLDER,
  REFERRAL_EXAMPLE,
  REFERRAL_URL_TEMPLATE_MAX_LENGTH,
  SIGN_UP_EXAMPLE,
  SIGN_UP_URL_MAX_LENGTH,
} from './growth.constants';
import {
  useEarlyAccessProfiles,
  useEarlyAccessSettings,
  useSaveEarlyAccessSettings,
} from './growth.queries';
import { referralTemplateValid, signUpUrlValid } from './growth.rules';
import type { EarlyAccessSettings } from './growth.types';

// The early access form's settings, read by every role: the profiles a visitor picks from (added
// and removed at once), then the referral link each person on the waitlist shares (saved with
// Save).
export function EarlyAccessSettingsPage() {
  const { t } = useI18n();
  const settings = useEarlyAccessSettings();
  const { list, add, remove } = useEarlyAccessProfiles();
  return (
    <Page
      width="narrow"
      title={t('earlyAccess.settingsTitle')}
      description={t('earlyAccess.lead')}
      back={{ to: routePath('earlyAccessRequests'), label: t('earlyAccess.requests.title') }}
    >
      <div className="flex flex-col gap-5">
        <CodeList
          id="early-access-profiles"
          list={list}
          add={add}
          remove={remove}
          text={{
            title: t('earlyAccess.profiles.title'),
            description: t('earlyAccess.profiles.lead'),
            empty: t('earlyAccess.profiles.empty'),
            hint: t('earlyAccess.profiles.hint'),
            placeholder: 'NEW_PROFILE',
            add: t('growthLists.profile.add'),
            removeTitle: (code) => t('growthLists.profile.removeTitle', { code }),
            removeDescription: () => t('growthLists.profile.removeDescription'),
          }}
        />
        <QueryState query={settings}>
          {(stored) => (
            <>
              <SignUpCard stored={stored} />
              <ReferralCard stored={stored} />
            </>
          )}
        </QueryState>
      </div>
    </Page>
  );
}

// The referral link template: an http(s) address holding {code} once, or empty for none.
function ReferralCard({ stored }: { stored: EarlyAccessSettings }) {
  const { t } = useI18n();
  const can = useCan('write');
  const save = useSaveEarlyAccessSettings();
  const [link, setLink] = useState(stored.referralUrlTemplate ?? '');
  const [invalid, setInvalid] = useState(false);
  const value = link.trim() || null;
  const submit = () => {
    const refused = !referralTemplateValid(link);
    setInvalid(refused);
    if (!refused) save.mutate({ referralUrlTemplate: value });
  };
  return (
    <SettingsCard
      title={t('earlyAccess.referral.title')}
      description={t('earlyAccess.referral.lead')}
      dirty={value !== stored.referralUrlTemplate}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      {...(can ? { onSubmit: submit } : {})}
    >
      <FormRow
        id="early-access-template"
        label={t('earlyAccess.referral.label')}
        description={t('earlyAccess.referral.hint', { placeholder: REFERRAL_CODE_PLACEHOLDER })}
        error={
          invalid
            ? t('earlyAccess.referral.invalid', { placeholder: REFERRAL_CODE_PLACEHOLDER })
            : undefined
        }
      >
        <Input
          id="early-access-template"
          value={link}
          onChange={(event) => {
            setLink(event.target.value);
            setInvalid(false);
          }}
          type="url"
          inputMode="url"
          className="font-mono text-xs"
          placeholder={REFERRAL_EXAMPLE}
          spellCheck={false}
          maxLength={REFERRAL_URL_TEMPLATE_MAX_LENGTH}
          autoComplete="off"
          disabled={!can}
          aria-invalid={invalid || undefined}
        />
      </FormRow>
    </SettingsCard>
  );
}

// The sign-up page an invitation links to: without it, nobody can be invited.
function SignUpCard({ stored }: { stored: EarlyAccessSettings }) {
  const { t } = useI18n();
  const can = useCan('write');
  const save = useSaveEarlyAccessSettings();
  const [address, setAddress] = useState(stored.signUpUrl ?? '');
  const [invalid, setInvalid] = useState(false);
  const value = address.trim() || null;
  const submit = () => {
    const refused = !signUpUrlValid(address);
    setInvalid(refused);
    // The API takes the referral link on every save; the current one is kept.
    if (!refused)
      save.mutate({ referralUrlTemplate: stored.referralUrlTemplate, signUpUrl: value });
  };
  return (
    <SettingsCard
      title={t('earlyAccess.signUp.title')}
      description={t('earlyAccess.signUp.lead')}
      dirty={value !== stored.signUpUrl}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      {...(can ? { onSubmit: submit } : {})}
    >
      <FormRow
        id="early-access-sign-up"
        label={t('earlyAccess.signUp.label')}
        description={t('earlyAccess.signUp.hint')}
        error={invalid ? t('earlyAccess.signUp.invalid') : undefined}
      >
        <Input
          id="early-access-sign-up"
          value={address}
          onChange={(event) => {
            setAddress(event.target.value);
            setInvalid(false);
          }}
          type="url"
          inputMode="url"
          className="font-mono text-xs"
          placeholder={SIGN_UP_EXAMPLE}
          spellCheck={false}
          maxLength={SIGN_UP_URL_MAX_LENGTH}
          autoComplete="off"
          disabled={!can}
          aria-invalid={invalid || undefined}
        />
      </FormRow>
    </SettingsCard>
  );
}
