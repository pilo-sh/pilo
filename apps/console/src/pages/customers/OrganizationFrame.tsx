import { Button } from '@shadcnstack/react/components/button';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { cn } from '@shadcnstack/react/lib/utils';
import { ArrowLeft, SearchX } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { BrandMark } from '@/components/patterns/BrandMark';
import { DetailsList } from '@/components/patterns/DetailsList';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { PageTabs } from '@/components/patterns/PageTabs';
import type { DetailItem } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import type { ConsoleLocale, Translate } from '@/i18n/i18n.types';
import { errorKey } from '@/lib/errors';
import { formatDate, formatNumber } from '@/lib/format';
import { COMMERCE_STATUS_TONES } from './customers.constants';
import { OrganizationMenu } from './OrganizationMenu';
import { OrganizationLogo, OrganizationLogoError, useOrganizationLogo } from './OrganizationLogo';
import {
  formatCredits,
  isNotFound,
  moneyList,
  organizationSubtitle,
  providerName,
  organizationTitle,
} from './customers.helpers';
import { useCommerce, useCredits, useOrganization } from './customers.queries';
import type { OrganizationCommerce, OrganizationFact } from './customers.types';

// The detail side of the organizations: a header (tile, title, one line, the tab's actions), the
// key figures, the tabs, then the tab's sections beside the Details column. When the tab's read
// failed because no organization has this id, the page says so instead.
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
  const missing = summary.data === null || isNotFound(error);
  const logo = useOrganizationLogo(id);
  const menu = organization && ref;

  return (
    <div className="@container mx-auto flex w-full max-w-[1280px] flex-col gap-7 px-4 pt-6 pb-16 md:px-8 lg:pt-8">
      <Link
        to={routePath('customerOrganizations')}
        className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-brand-text hover:underline lg:hidden"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        {t('customerOrganizations.title')}
      </Link>

      {missing ? (
        <EmptyState
          icon={SearchX}
          title={t(error ? errorKey(error) : 'errors.organizationNotFound')}
          description={t('customers.organization.notFoundLead')}
          action={
            <Button variant="outline" asChild>
              <Link to={routePath('customerOrganizations')}>
                {t('customers.organization.backToList')}
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="flex min-w-0 flex-1 basis-80 items-center gap-4">
              {ref ? (
                <OrganizationLogo
                  id={id}
                  label={organizationTitle(t, ref)}
                  logoUrl={organization?.logoUrl ?? null}
                  control={logo}
                />
              ) : (
                <Skeleton className="size-11 shrink-0 rounded-lg" />
              )}
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h1 className="min-w-0 truncate text-[28px] leading-[34px] font-semibold tracking-[-0.02em]">
                    {summary.isPending ? (
                      <Skeleton className="h-8 w-56" />
                    ) : ref ? (
                      organizationTitle(t, ref)
                    ) : (
                      id
                    )}
                  </h1>
                  {organization && (
                    <StatusBadge tone={COMMERCE_STATUS_TONES[organization.commerce.status]}>
                      {t(`customers.organizations.status.${organization.commerce.status}`)}
                    </StatusBadge>
                  )}
                </div>
                {organization && ref ? (
                  <p className="truncate text-sm text-foreground-secondary">
                    {organizationSubtitle(t, ref)}
                    <span aria-hidden="true"> · </span>
                    {t('customers.organization.since', {
                      date: formatDate(locale, organization.createdAt),
                    })}
                  </p>
                ) : (
                  summary.isPending && <Skeleton className="h-4 w-64" />
                )}
              </div>
            </div>
            {(actions || menu) && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {actions}
                {menu && (
                  <OrganizationMenu
                    id={id}
                    label={organizationTitle(t, ref)}
                    name={organization.kind === 'TEAM' ? organization.name : null}
                    ownerEmail={organization.owner?.email ?? null}
                  />
                )}
              </div>
            )}
          </header>
          <OrganizationLogoError control={logo} />

          {summary.isError ? (
            <ErrorAlert error={summary.error} onRetry={() => void summary.refetch()} />
          ) : (
            <OrganizationFacts id={id} />
          )}

          <PageTabs
            label={t('customers.organization.tabs')}
            tabs={[
              {
                to: routePath('customerOrganization', { organization: id }),
                label: t('customers.organization.overview'),
              },
              {
                to: routePath('customerOrganizationMembers', { organization: id }),
                label: t('customerOrganizations.tabs.members'),
              },
              {
                to: routePath('customerOrganizationCredits', { organization: id }),
                label: t('customerOrganizations.tabs.credits'),
              },
              {
                to: routePath('customerOrganizationUsage', { organization: id }),
                label: t('customerOrganizations.tabs.usage'),
              },
              {
                to: routePath('customerOrganizationLedger', { organization: id }),
                label: t('customerOrganizations.tabs.ledger'),
              },
              {
                to: routePath('customerOrganizationActivity', { organization: id }),
                label: t('customerOrganizations.tabs.activity'),
              },
            ]}
          />

          <div className="grid gap-10 @min-[46rem]:grid-cols-[minmax(0,1fr)_15rem] @min-[46rem]:gap-8 @min-[64rem]:grid-cols-[minmax(0,1fr)_17rem] @min-[64rem]:gap-10">
            <div className="flex min-w-0 flex-col gap-10">
              {error ? <ErrorAlert error={error} /> : children}
            </div>
            <aside className="min-w-0">
              <OrganizationDetails id={id} />
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

// The key figures the API gives, large: MRR (with the primary product under it), what it paid
// since the start, the credits available, the members (with their roles under them).
function OrganizationFacts({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const organization = useOrganization(id).data;
  const commerce = useCommerce(id).data;
  const credits = useCredits(id).data;

  const facts: OrganizationFact[] = [
    {
      id: 'mrr',
      label: t('customers.organization.facts.mrr'),
      value: organization ? (moneyList(locale, organization.commerce.mrr) ?? '—') : '',
      caption: commerce ? mrrCaption(t, locale, commerce) : undefined,
    },
    {
      id: 'revenue',
      label: t('customers.organization.facts.revenue'),
      value: organization ? (moneyList(locale, organization.revenue) ?? '—') : '',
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
      value: credits ? formatCredits(locale, credits.available) : '',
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
      value: organization ? formatNumber(locale, organization.memberCount) : '',
      caption: organization
        ? organization.membersByRole
            .map((role) => `${formatNumber(locale, role.count)} ${role.name}`)
            .join(' · ') || t(`customers.organizations.kind.${organization.kind}`)
        : undefined,
    },
  ];

  return (
    <dl className="grid grid-cols-2 border-y border-border @min-[46rem]:grid-cols-4">
      {facts.map((fact, index) => (
        <div
          key={fact.id}
          className={cn(
            'flex min-w-0 flex-col gap-0.5 py-4 pr-4',
            index % 2 === 1 && 'border-l border-border pl-4 @min-[46rem]:pl-5',
            index === 2 &&
              'border-t border-border @min-[46rem]:border-t-0 @min-[46rem]:border-l @min-[46rem]:pl-5',
            index === 3 && 'border-t @min-[46rem]:border-t-0',
          )}
        >
          <dt className="text-sm font-medium text-foreground-secondary">{fact.label}</dt>
          <dd className="truncate text-xl leading-7 font-semibold tracking-[-0.01em] tabular-nums">
            {fact.value || <Skeleton className="my-1 h-5 w-24" />}
          </dd>
          {fact.caption !== undefined ? (
            <dd
              className="line-clamp-2 text-xs leading-4 text-pretty text-foreground-secondary"
              title={fact.caption}
            >
              {fact.caption}
            </dd>
          ) : (
            !fact.value && (
              <dd>
                <Skeleton className="mt-1 h-3.5 w-32" />
              </dd>
            )
          )}
        </div>
      ))}
    </dl>
  );
}

// Under the MRR: what each paying subscription brings (Pro 19,00 € + Storage 4,00 €) when there
// are several, else the primary product.
function mrrCaption(t: Translate, locale: ConsoleLocale, commerce: OrganizationCommerce): string {
  const paying = commerce.subscriptions.filter((one) => one.mrr);
  if (paying.length > 1) {
    return paying
      .map((one) => `${one.product.name} ${moneyList(locale, one.mrr ? [one.mrr] : []) ?? ''}`)
      .join(' + ');
  }
  const primary = commerce.primaryProduct;
  return primary
    ? t(`customerOrganizations.primaryOrigin.${primary.origin}`, {
        name: primary.name,
        revision: primary.revision,
      })
    : t('customerOrganizations.noPrimaryProduct');
}

// The right column, on every tab: what identifies the organization, its id copyable.
function OrganizationDetails({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const organization = useOrganization(id).data;
  const commerce = useCommerce(id).data;
  const primary = commerce?.primaryProduct;
  const providers = [
    ...new Set(commerce?.subscriptions.flatMap((one) => (one.provider ? [one.provider] : []))),
  ];
  const items: DetailItem[] = [
    {
      id: 'id',
      label: t('customers.organization.details.id'),
      value: <span className="font-mono text-xs break-all">{id}</span>,
      copy: id,
    },
  ];
  if (organization) {
    items.push(
      {
        id: 'owner',
        label: t('customers.organization.details.owner'),
        value: organization.owner?.email ?? t('customerOrganizations.noOwner'),
        copy: organization.owner?.email,
      },
      {
        id: 'kind',
        label: t('customers.organization.details.kind'),
        value: t(`customers.organizations.kind.${organization.kind}`),
      },
    );
  }
  if (providers.length) {
    items.push({
      id: 'provider',
      label: t('customers.organization.details.provider'),
      value: (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {providers.map((provider) => (
            <span key={provider} className="inline-flex items-center gap-2">
              <BrandMark id={provider} name={providerName(provider)} size="sm" />
              {providerName(provider)}
            </span>
          ))}
        </span>
      ),
    });
  }
  if (commerce) {
    items.push({
      id: 'primary',
      label: t('customerOrganizations.primaryProduct'),
      value: primary
        ? t(`customerOrganizations.primaryOrigin.${primary.origin}`, {
            name: primary.name,
            revision: primary.revision,
          })
        : t('customerOrganizations.noPrimaryProduct'),
    });
  }
  if (organization) {
    items.push({
      id: 'created',
      label: t('customers.organization.details.created'),
      value: formatDate(locale, organization.createdAt),
    });
  }
  return <DetailsList title={t('customers.organization.details.title')} items={items} />;
}
