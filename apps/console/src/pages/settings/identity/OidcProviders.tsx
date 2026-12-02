import { Button } from '@shadcnstack/react/components/button';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { BrandMark } from '@/components/patterns/BrandMark';
import { Section } from '@/components/patterns/Page';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import type { OAuthProvider } from './identity.types';
import { MethodRow } from './MethodRow';

// The instance's own OpenID Connect providers (Okta, Auth0, Keycloak…), each under its own id, in
// the same rows as the built-in methods: the mark (a known service's logo when its id names it),
// the name, the discovery address, the state and « Manage ».
export function OidcProviders({
  providers,
  editable,
}: {
  providers: readonly OAuthProvider[];
  editable: boolean;
}) {
  const { t } = useI18n();
  const rows = providers.filter((one) => one.type === 'oidc');
  const add = editable && (
    <Button asChild variant="outline" size="sm">
      <Link to={`${routePath('signInProviderNew')}?type=oidc`}>
        <Plus aria-hidden="true" />
        {t('identity.oidc.new')}
      </Link>
    </Button>
  );

  return (
    <Section
      title={t('identity.oidc.title')}
      description={t('identity.oidc.lead')}
      actions={rows.length > 0 && add}
    >
      {rows.length > 0 ? (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
          {rows.map((provider) => (
            <MethodRow
              key={provider.provider}
              mark={<BrandMark id={provider.provider} name={provider.displayName} size="md" />}
              name={provider.displayName}
              detail={provider.options.discoveryUrl ?? provider.provider}
              mono
              state={provider.enabled ? 'enabled' : 'disabled'}
              action={
                editable
                  ? {
                      to: routePath('signInProvider', { provider: provider.provider }),
                      label: t('identity.methods.manage'),
                      name: provider.displayName,
                    }
                  : undefined
              }
            />
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium">{t('identity.oidc.empty')}</span>
            <span className="text-[13px] text-foreground-secondary">
              {t('identity.oidc.emptyLead')}
            </span>
          </div>
          {add}
        </div>
      )}
    </Section>
  );
}
