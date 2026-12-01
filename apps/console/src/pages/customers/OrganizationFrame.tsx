import { Avatar, AvatarFallback } from '@shadcnstack/react/components/avatar';
import { CopyButton } from '@shadcnstack/react/components/copy-button';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { StatTile } from '@shadcnstack/react/components/stat-tile';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { PageTabs } from '@/components/patterns/PageTabs';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import type { ConsoleLocale, Translate } from '@/i18n/i18n.types';
import { formatDate, formatNumber } from '@/lib/format';
import { COMMERCE_STATUS_TONES } from './customers.constants';
import {
  formatCredits,
  moneyList,
  organizationInitials,
  organizationTitle,
} from './customers.helpers';
import { useCommerce, useCredits, useOrganization } from './customers.queries';
import type { OrganizationCommerce, OrganizationFact } from './customers.types';

// The detail side of the organizations: its tile and title (the owner for a personal one), id,
// owner and since when, the page's actions, the key figures, then the tabs. When the tab's own
// read failed (no organization has this id), its error replaces the figures and tabs.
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
  const organization = summary.data;
  const ref = organization
    ? { name: organization.name, ownerEmail: organization.owner?.email ?? null }
    : undefined;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pt-6 pb-16 lg:px-8">
      <Link
        to={routePath('customerOrganizations')}
        className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground lg:hidden"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        {t('customerOrganizations.title')}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          {ref && (
            <Avatar shape="square" className="size-11" aria-hidden="true">
              <AvatarFallback className="text-sm font-medium">
                {organizationInitials(ref)}
              </AvatarFallback>
            </Avatar>
          )}
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {summary.isPending ? (
                <Skeleton className="h-8 w-64" />
              ) : ref ? (
                organizationTitle(t, ref)
              ) : (
                <span className="font-mono break-all">{id}</span>
              )}
            </h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1 font-mono">
                {id}
                <CopyButton
                  value={id}
                  label={t('customers.organization.copyId')}
                  copiedLabel={t('customers.organization.copied')}
                  variant="ghost"
                  size="xs"
                />
              </span>
              {organization && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{organization.owner?.email ?? t('customerOrganizations.noOwner')}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t('customers.organization.since', {
                      date: formatDate(locale, organization.createdAt),
                    })}
                  </span>
                  <StatusBadge tone={COMMERCE_STATUS_TONES[organization.commerce.status]}>
                    {t(`customers.organizations.status.${organization.commerce.status}`)}
                  </StatusBadge>
                </>
              )}
            </p>
          </div>
        </div>
        {!error && actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>

      {error ? (
        <ErrorAlert error={error} />
      ) : (
        <>
          <OrganizationFacts id={id} />
          <PageTabs
            label={t('customers.organization.tabs')}
            tabs={[
              {
                to: routePath('customerOrganization', { organization: id }),
                label: t('customers.organization.overview'),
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
    </div>
  );
}

// The key figures the API gives: MRR (with the primary offer under it), what it paid since the
// start, the credits available, the members (with their roles under them).
function OrganizationFacts({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const organization = useOrganization(id).data;
  const commerce = useCommerce(id).data;
  const credits = useCredits(id).data;

  const facts: OrganizationFact[] = [
    {
      id: 'mrr',
      label: t('customers.organization.facts.mrr'),
      value: organization ? (moneyList(locale, organization.commerce.mrr) ?? '—') : '…',
      caption: commerce ? mrrCaption(t, locale, commerce) : undefined,
    },
    {
      id: 'revenue',
      label: t('customers.organization.facts.revenue'),
      value: organization ? (moneyList(locale, organization.revenue) ?? '—') : '…',
      caption: organization
        ? t(
            'customers.organization.facts.payments',
            organization.revenue.reduce((sum, one) => sum + one.payments, 0),
          )
        : undefined,
    },
    {
      id: 'credits',
      label: t('customers.organization.facts.credits'),
      value: credits ? formatCredits(locale, credits.available) : '…',
      caption: credits
        ? credits.nextExpiry
          ? t('customers.organization.facts.expiry', {
              amount: formatCredits(locale, credits.nextExpiry.amount),
              date: formatDate(locale, credits.nextExpiry.at),
            })
          : t('organizationCredits.available.lead', { unit: credits.unitName })
        : undefined,
    },
    {
      id: 'members',
      label: t('customers.organization.facts.members'),
      value: organization ? formatNumber(locale, organization.memberCount) : '…',
      caption: organization
        ? organization.membersByRole
            .map((role) => `${formatNumber(locale, role.count)} ${role.name}`)
            .join(' · ') || t(`customers.organizations.kind.${organization.kind}`)
        : undefined,
    },
  ];

  return (
    <div className="grid overflow-hidden rounded-card border border-border bg-card sm:grid-cols-2 xl:grid-cols-4">
      {facts.map((fact) => (
        <StatTile
          key={fact.id}
          size="sm"
          label={fact.label}
          value={fact.value}
          caption={fact.caption}
          className="-mt-px -ml-px border-t border-l border-border px-4 py-3"
        />
      ))}
    </div>
  );
}

// Under the MRR: what each paying subscription brings (Pro 19,00 € + Storage 4,00 €) when there
// are several, else the primary offer.
function mrrCaption(t: Translate, locale: ConsoleLocale, commerce: OrganizationCommerce): string {
  const paying = commerce.subscriptions.filter((one) => one.mrr);
  if (paying.length > 1) {
    return paying
      .map((one) => `${one.offer.name} ${moneyList(locale, one.mrr ? [one.mrr] : []) ?? ''}`)
      .join(' + ');
  }
  const primary = commerce.primaryOffer;
  return primary
    ? t(`customerOrganizations.primaryOrigin.${primary.origin}`, {
        name: primary.name,
        revision: primary.revision,
      })
    : t('customerOrganizations.noPrimaryOffer');
}
