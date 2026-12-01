import { Badge } from '@shadcnstack/react/components/badge';
import { CopyButton } from '@shadcnstack/react/components/copy-button';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import type { ReactNode } from 'react';
import { routePath } from '@/app/routes';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { PageTabs } from '@/components/patterns/PageTabs';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { organizationSubtitle, organizationTitle } from './customers.helpers';
import { useCommerce, useOrganization } from './customers.queries';

// Every page of an organization: back to the list, its title (the owner for a personal one), its
// id, kind, members and primary offer, the page's actions, then the tabs. When the tab's own read
// failed (no organization has this id), its error replaces the tabs.
export function OrganizationFrame({
  id,
  actions,
  error,
  children,
}: {
  id: string;
  actions?: ReactNode;
  error?: unknown;
  children: ReactNode;
}) {
  const { t, locale } = useI18n();
  const summary = useOrganization(id);
  const commerce = useCommerce(id);
  const organization = summary.data;
  const ref = organization
    ? { name: organization.name, ownerEmail: organization.owner?.email ?? null }
    : undefined;
  const primary = commerce.data?.primaryOffer;

  return (
    <Page
      back={{ to: routePath('customerOrganizations'), label: t('customerOrganizations.title') }}
      title={
        summary.isPending ? (
          <Skeleton className="h-8 w-64" />
        ) : ref ? (
          organizationTitle(t, ref)
        ) : (
          <span className="font-mono break-all">{id}</span>
        )
      }
      description={
        ref && (
          <>
            {organizationSubtitle(t, ref)}
            {' · '}
            {t('customerOrganizations.members', organization?.memberCount ?? 0)}
            {' · '}
            {t('customers.organization.created', {
              date: formatDate(locale, organization?.createdAt),
            })}
          </>
        )
      }
      meta={
        <>
          {organization && (
            <Badge variant="outline">
              {t(`customers.organizations.kind.${organization.kind}`)}
            </Badge>
          )}
          <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
            {id}
            <CopyButton
              value={id}
              label={t('customers.organization.copyId')}
              copiedLabel={t('customers.organization.copied')}
              variant="ghost"
              size="xs"
            />
          </span>
          {commerce.data && (
            <span className="text-xs text-muted-foreground">
              {t('customerOrganizations.primaryOffer')}{' '}
              {primary ? (
                <span className="text-foreground">
                  {t(`customerOrganizations.primaryOrigin.${primary.origin}`, {
                    name: primary.name,
                    revision: primary.revision,
                  })}
                </span>
              ) : (
                t('customerOrganizations.noPrimaryOffer')
              )}
            </span>
          )}
        </>
      }
      actions={error ? undefined : actions}
    >
      {error ? (
        <ErrorAlert error={error} />
      ) : (
        <>
          <PageTabs
            label={t('customers.organization.tabs')}
            tabs={[
              {
                to: routePath('customerOrganization', { organization: id }),
                label: t('customerOrganizations.tabs.commerce'),
              },
              {
                to: routePath('customerOrganizationCredits', { organization: id }),
                label: t('customerOrganizations.tabs.credits'),
              },
              {
                to: routePath('customerOrganizationLedger', { organization: id }),
                label: t('customerOrganizations.tabs.ledger'),
              },
            ]}
          />
          {children}
        </>
      )}
    </Page>
  );
}
