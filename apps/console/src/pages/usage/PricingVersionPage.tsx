import { Navigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { FactList } from '@/components/patterns/FormRow';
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
      meta={inForce ? <StatusBadge tone="success">{t('pricing.inForce')}</StatusBadge> : undefined}
      description={t('usageForms.versionLead')}
    >
      <QueryState query={versions}>
        {() =>
          version && (
            <>
              <FactList
                items={[
                  {
                    label: t('pricing.published'),
                    value: formatDateTime(locale, version.publishedAt),
                  },
                  {
                    label: t('usageForms.status'),
                    value: inForce ? t('pricing.inForce') : t('usageForms.replaced'),
                  },
                  { label: t('pricing.rules'), value: version.rules.length },
                ]}
              />
              <Section title={t('pricing.rules')}>
                <RulesTable rules={version.rules} />
                <p className="text-xs text-muted-foreground">{t('pricing.foot')}</p>
              </Section>
            </>
          )
        }
      </QueryState>
    </Page>
  );
}
