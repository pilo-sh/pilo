import { Button } from '@shadcnstack/react/components/button';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { DataTable } from '@/components/patterns/DataTable';
import { Section } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import type { OAuthProvider } from './identity.types';

function href(provider: OAuthProvider): string {
  return routePath('signInProvider', { provider: provider.provider });
}

// The instance's own OpenID Connect providers (Okta, Auth0, Keycloak…), each under its own id.
export function OidcProvidersTable({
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
  const columns: DataColumn<OAuthProvider>[] = [
    {
      id: 'name',
      header: t('identity.oidc.name'),
      cell: (provider) =>
        editable ? (
          <Link to={href(provider)} className="font-medium hover:underline">
            {provider.displayName}
          </Link>
        ) : (
          <span className="font-medium">{provider.displayName}</span>
        ),
    },
    {
      id: 'id',
      header: t('identity.oidc.id'),
      cell: (provider) => <span className="font-mono text-xs">{provider.provider}</span>,
    },
    {
      id: 'discovery',
      header: t('identity.oidc.discovery'),
      className: 'max-w-80',
      cell: (provider) => (
        <span className="block truncate font-mono text-xs text-foreground-secondary">
          {provider.options.discoveryUrl}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('identity.oidc.status'),
      cell: (provider) => (
        <StatusBadge tone={provider.enabled ? 'success' : 'neutral'}>
          {t(provider.enabled ? 'identity.methods.enabled' : 'identity.methods.disabled')}
        </StatusBadge>
      ),
    },
  ];

  return (
    <Section
      title={t('identity.oidc.title')}
      description={t('identity.oidc.lead')}
      actions={rows.length > 0 && add}
    >
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(provider) => provider.provider}
        rowHref={editable ? href : undefined}
        empty={{
          title: t('identity.oidc.empty'),
          action: add,
        }}
      />
    </Section>
  );
}
