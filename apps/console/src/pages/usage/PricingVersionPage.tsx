import { Navigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { DetailsList } from '@/components/patterns/DetailsList';
import { Page, Section } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime } from '@/lib/format';
import { RulesTable } from './RulesTable';
import { usePricingVersions } from './usage.queries';

// One pricing version, read only: when it was published, whether it is in force, then its
// rules. An unknown version goes back to the versions.
export function PricingVersionPage() {
  const { t, locale } = useI18n();
  const params = useParams();
  const versions = usePricingVersions();
  const version = versions.data?.find((one) => String(one.number) === params.version);
  const inForce = version !== undefined && versions.data?.[0]?.number === version.number;

  if (versions.data && !version) return <Navigate to={routePath('pricing')} replace />;

  return (
    <Page
      title={version ? t('pricing.version', { number: version.number }) : t('pricing.title')}
      back={{ to: routePath('pricing'), label: t('pricing.back') }}
      badges={
        inForce ? <StatusBadge tone="success">{t('pricing.inForce')}</StatusBadge> : undefined
      }
      description={t('usageForms.versionLead')}
    >
      <QueryState query={versions}>
        {() =>
          version && (
            <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_272px]">
              <Section title={t('pricing.rules')}>
                <RulesTable rules={version.rules} />
                <p className="text-[13px] text-foreground-secondary">{t('pricing.foot')}</p>
              </Section>
              <DetailsList
                title={t('usageForms.details')}
                items={[
                  {
                    id: 'published',
                    label: t('pricing.published'),
                    value: (
                      <span className="tabular-nums">
                        {formatDateTime(locale, version.publishedAt)}
                      </span>
                    ),
                  },
                  {
                    id: 'status',
                    label: t('usageForms.status'),
                    value: (
                      <StatusBadge tone={inForce ? 'success' : 'neutral'}>
                        {inForce ? t('pricing.inForce') : t('usageForms.replaced')}
                      </StatusBadge>
                    ),
                  },
                  {
                    id: 'rules',
                    label: t('pricing.rules'),
                    value: <span className="tabular-nums">{version.rules.length}</span>,
                  },
                ]}
              />
            </div>
          )
        }
      </QueryState>
    </Page>
  );
}
