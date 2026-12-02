import { Button } from '@shadcnstack/react/components/button';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { Coins, Pencil } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { EmptyState } from '@/components/patterns/EmptyState';
import { Page, Section } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { RulesTable } from './RulesTable';
import { usePricingVersions } from './usage.queries';
import type { PricingVersion } from './usage.types';

// How many credits each unit of usage costs: the version in force with its rules, then the
// earlier ones. A version never changes: editing the rules publishes the next one.
export function PricingPage() {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const versions = usePricingVersions();
  const current = versions.data?.[0];
  return (
    <Page
      title={t('pricing.title')}
      description={t('pricing.lead')}
      actions={can && current ? <EditRulesLink label={t('pricing.edit')} /> : undefined}
    >
      <QueryState
        query={versions}
        loading={
          <Section title={<Skeleton className="h-5 w-48" />}>
            <RulesTable rules={undefined} />
          </Section>
        }
      >
        {(list) => {
          const [inForce, ...earlier] = list;
          if (!inForce) {
            return (
              <EmptyState
                icon={Coins}
                title={t('pricing.empty.title')}
                description={t('pricing.empty.lead')}
                action={can && <EditRulesLink label={t('pricing.empty.add')} />}
              />
            );
          }
          return (
            <>
              <Section
                title={
                  <span className="flex flex-wrap items-center gap-2.5">
                    <Link
                      to={routePath('pricingVersion', { version: inForce.number })}
                      className="hover:underline"
                    >
                      {t('pricing.version', { number: inForce.number })}
                    </Link>
                    <StatusBadge tone="success">{t('pricing.inForce')}</StatusBadge>
                    <span className="text-[13px] font-normal text-foreground-secondary tabular-nums">
                      {t('pricing.since', { date: formatDateTime(locale, inForce.publishedAt) })}
                    </span>
                  </span>
                }
              >
                <RulesTable rules={inForce.rules} />
                <p className="text-[13px] text-foreground-secondary">{t('pricing.foot')}</p>
              </Section>
              {earlier.length > 0 && (
                <Section title={t('pricing.earlier')}>
                  <DataTable<PricingVersion>
                    columns={[
                      {
                        id: 'version',
                        header: t('pricing.versionColumn'),
                        className: 'w-40 font-medium',
                        cell: (version) => (
                          <Link
                            to={routePath('pricingVersion', { version: version.number })}
                            className="hover:underline"
                            aria-label={t('pricing.viewNamed', { number: version.number })}
                          >
                            {t('pricing.version', { number: version.number })}
                          </Link>
                        ),
                      },
                      {
                        id: 'published',
                        header: t('pricing.published'),
                        className: 'text-foreground-secondary tabular-nums',
                        cell: (version) => formatDateTime(locale, version.publishedAt),
                      },
                      {
                        id: 'rules',
                        header: t('pricing.rules'),
                        numeric: true,
                        className: 'w-28',
                        cell: (version) => version.rules.length,
                      },
                      {
                        id: 'view',
                        header: <span className="sr-only">{t('pricing.view')}</span>,
                        className: 'w-20 text-right',
                        cell: (version) => (
                          <Link
                            to={routePath('pricingVersion', { version: version.number })}
                            className="text-sm font-medium text-brand-text hover:underline"
                            tabIndex={-1}
                            aria-hidden="true"
                          >
                            {t('pricing.view')}
                          </Link>
                        ),
                      },
                    ]}
                    rows={earlier}
                    rowKey={(version) => String(version.number)}
                    rowHref={(version) => routePath('pricingVersion', { version: version.number })}
                    empty={{ title: t('pricing.earlier') }}
                  />
                </Section>
              )}
            </>
          );
        }}
      </QueryState>
    </Page>
  );
}

function EditRulesLink({ label }: { label: string }) {
  return (
    <Button asChild>
      <Link to={routePath('pricingEdit')}>
        <Pencil aria-hidden="true" />
        {label}
      </Link>
    </Button>
  );
}
