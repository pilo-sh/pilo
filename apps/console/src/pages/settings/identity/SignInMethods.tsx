import { Mail } from 'lucide-react';
import { BrandMark } from '@/components/patterns/BrandMark';
import { Section } from '@/components/patterns/Page';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { BUILT_IN_PROVIDERS, PROVIDER_NAMES } from './identity.constants';
import type { OAuthProvider, SignInMethodRow } from './identity.types';
import { MethodRow } from './MethodRow';

// The ways people sign in: email and password, always on, then each built-in service, set up
// (offered or not) or not yet. For owners and admins, each service has its button: « Set up »
// opens a new provider's sheet, « Manage » the stored one.
export function SignInMethods({
  providers,
  editable,
}: {
  providers: readonly OAuthProvider[];
  editable: boolean;
}) {
  const { t } = useI18n();
  const add = routePath('signInProviderNew');
  const rows: SignInMethodRow[] = BUILT_IN_PROVIDERS.map((type) => ({
    type,
    name: PROVIDER_NAMES[type],
    provider: providers.find((one) => one.provider === type),
  }));

  return (
    <Section title={t('identity.methods.title')} description={t('identity.methods.lead')}>
      <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
        <MethodRow
          mark={
            <span
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-card"
              aria-hidden="true"
            >
              <Mail className="size-4 text-foreground-secondary" />
            </span>
          }
          name={t('identity.methods.password.name')}
          detail={t('identity.methods.password.lead')}
          state="alwaysOn"
        />
        {rows.map((row) => (
          <MethodRow
            key={row.type}
            mark={<BrandMark id={row.type} name={row.name} size="md" />}
            name={row.name}
            detail={t('identity.methods.providerLead', { name: row.name })}
            state={row.provider ? (row.provider.enabled ? 'enabled' : 'disabled') : 'notSetUp'}
            action={
              editable
                ? {
                    to: row.provider
                      ? routePath('signInProvider', { provider: row.type })
                      : `${add}?type=${row.type}`,
                    label: t(row.provider ? 'identity.methods.manage' : 'identity.methods.setUp'),
                    name: row.name,
                  }
                : undefined
            }
          />
        ))}
      </ul>
    </Section>
  );
}
