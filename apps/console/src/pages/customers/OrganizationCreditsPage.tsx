import { Button } from '@shadcnstack/react/components/button';
import { Progress } from '@shadcnstack/react/components/progress';
import { cn } from '@shadcnstack/react/lib/utils';
import { CalendarRange, Gauge, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Section } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { QueryState } from '@/components/patterns/QueryState';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { GrantCreditsSheet } from './GrantCreditsSheet';
import { OrganizationFrame } from './OrganizationFrame';
import { SectionEmpty } from './SectionEmpty';
import { SectionTable } from './SectionTable';
import { GRANT_CREDITS_PARAM } from './customers.constants';
import { formatCredits, isNotFound, periodLabel } from './customers.helpers';
import { useCredits } from './customers.queries';
import type { OrganizationCredits } from './customers.types';

// An organization's credits: available (reservations not deducted), reserved and debt; the
// period's allowance and how much of it is used; and the quantities included per meter. Owners
// and admins offer credits by hand.
export function OrganizationCreditsPage() {
  const { t } = useI18n();
  const id = useParams().organization ?? '';
  const credits = useCredits(id);
  const canWrite = useCan('write');
  const [search] = useSearchParams();
  const [granting, setGranting] = useState(search.has(GRANT_CREDITS_PARAM));

  return (
    <OrganizationFrame
      id={id}
      error={isNotFound(credits.error) ? credits.error : undefined}
      actions={
        credits.data &&
        canWrite && (
          <Button onClick={() => setGranting(true)}>
            <Plus aria-hidden="true" />
            {t('offerCredits.open', { unit: credits.data.unitName })}
          </Button>
        )
      }
    >
      <QueryState query={credits}>
        {(data) => (
          <>
            <CreditsContent credits={data} />
            {granting && canWrite && (
              <GrantCreditsSheet
                organizationId={id}
                unitName={data.unitName}
                onClose={() => setGranting(false)}
              />
            )}
          </>
        )}
      </QueryState>
    </OrganizationFrame>
  );
}

function CreditsContent({ credits }: { credits: OrganizationCredits }) {
  const { t, locale } = useI18n();
  const periodId = useId();
  const figures = [
    { id: 'available', value: credits.available },
    { id: 'reserved', value: credits.reserved },
    { id: 'debt', value: credits.debt },
  ] as const;

  const columns: DataColumn<OrganizationCredits['included'][number]>[] = [
    {
      id: 'meter',
      header: t('organizationCredits.included.meter'),
      cell: (row) => <span className="font-mono text-xs">{row.meter}</span>,
    },
    {
      id: 'period',
      header: t('organizationCredits.included.period'),
      cell: (row) => (
        <span className="text-foreground-secondary">
          {periodLabel(locale, row.periodStart, row.periodEnd)}
        </span>
      ),
    },
    {
      id: 'amount',
      header: t('organizationCredits.included.amount'),
      cell: (row) => formatCredits(locale, row.amount),
      numeric: true,
    },
    {
      id: 'used',
      header: t('organizationCredits.included.usedColumn'),
      cell: (row) => formatCredits(locale, row.used),
      numeric: true,
    },
    {
      id: 'remaining',
      header: t('organizationCredits.included.remaining'),
      cell: (row) => <span className="font-medium">{formatCredits(locale, row.remaining)}</span>,
      numeric: true,
    },
  ];

  return (
    <>
      <Section title={t('customers.creditsPage.balance')}>
        <dl className="grid gap-y-5 sm:grid-cols-3">
          {figures.map((figure, index) => (
            <div
              key={figure.id}
              className={cn(
                'flex min-w-0 flex-col gap-1 pr-4',
                index > 0 && 'sm:border-l sm:border-border sm:pl-5',
              )}
            >
              <dt className="text-sm font-medium text-foreground-secondary">
                {t(`organizationCredits.${figure.id}.title`)}
              </dt>
              <dd
                className={cn(
                  'text-xl leading-7 font-semibold tracking-[-0.01em] tabular-nums',
                  figure.id === 'debt' && figure.value > 0 && 'text-destructive',
                )}
              >
                {formatCredits(locale, figure.value)}
              </dd>
              <dd className="text-sm text-foreground-secondary">
                {t(`organizationCredits.${figure.id}.lead`, { unit: credits.unitName })}
              </dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section
        title={t('customers.creditsPage.periodTitle')}
        description={
          credits.period ? periodLabel(locale, credits.period.start, credits.period.end) : undefined
        }
      >
        {credits.period ? (
          <div className="flex flex-col gap-3">
            <p id={periodId} className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <span className="text-2xl leading-8 font-semibold tracking-[-0.01em]">
                {formatCredits(locale, credits.used)}
              </span>
              <span className="text-sm text-foreground-secondary">
                {t('customers.creditsPage.ofAllowance', {
                  allowance: formatCredits(locale, credits.allowance),
                })}
              </span>
            </p>
            <Progress
              value={Math.min(credits.used, credits.allowance)}
              max={credits.allowance > 0 ? credits.allowance : 1}
              aria-labelledby={periodId}
            />
            <p className="text-sm text-foreground-secondary">
              {t('organizationCredits.periodLead')}
            </p>
          </div>
        ) : (
          <SectionEmpty icon={CalendarRange} title={t('organizationCredits.noPeriod')} />
        )}
      </Section>

      <Section
        title={t('organizationCredits.included.title')}
        description={t('organizationCredits.included.lead')}
      >
        {credits.included.length ? (
          <SectionTable
            label={t('organizationCredits.included.title')}
            columns={columns}
            rows={credits.included}
            rowKey={(row) => row.meter}
          />
        ) : (
          <SectionEmpty icon={Gauge} title={t('organizationCredits.included.none')} />
        )}
      </Section>
    </>
  );
}
