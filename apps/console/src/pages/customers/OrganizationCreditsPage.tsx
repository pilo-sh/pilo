import { Button } from '@shadcnstack/react/components/button';
import { Card, CardContent } from '@shadcnstack/react/components/card';
import { Progress } from '@shadcnstack/react/components/progress';
import { StatTile } from '@shadcnstack/react/components/stat-tile';
import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { useParams } from 'react-router';
import { DataTable } from '@/components/patterns/DataTable';
import { Section } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { QueryState } from '@/components/patterns/QueryState';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { GrantCreditsSheet } from './GrantCreditsSheet';
import { OrganizationFrame } from './OrganizationFrame';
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
  const [granting, setGranting] = useState(false);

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
            {granting && (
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
    {
      id: 'period',
      header: t('organizationCredits.included.period'),
      cell: (row) => (
        <span className="text-muted-foreground">
          {periodLabel(locale, row.periodStart, row.periodEnd)}
        </span>
      ),
      className: 'whitespace-nowrap',
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-3 sm:grid-cols-3">
        {figures.map((figure) => (
          <StatTile
            key={figure.id}
            variant="card"
            size="sm"
            label={t(`organizationCredits.${figure.id}.title`)}
            value={formatCredits(locale, figure.value)}
            caption={t(`organizationCredits.${figure.id}.lead`, { unit: credits.unitName })}
          />
        ))}
      </div>

      {credits.period ? (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={periodId} className="text-sm font-semibold">
                {t('organizationCredits.period', {
                  period: periodLabel(locale, credits.period.start, credits.period.end),
                })}
              </h2>
              <p className="text-sm text-muted-foreground tabular-nums">
                {t('organizationCredits.used', {
                  used: formatCredits(locale, credits.used),
                  allowance: formatCredits(locale, credits.allowance),
                })}
              </p>
            </div>
            <Progress
              value={Math.min(credits.used, credits.allowance)}
              max={credits.allowance > 0 ? credits.allowance : 1}
              aria-labelledby={periodId}
            />
            <p className="text-xs text-muted-foreground">{t('organizationCredits.periodLead')}</p>
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">{t('organizationCredits.noPeriod')}</p>
      )}

      <Section
        title={t('organizationCredits.included.title')}
        description={t('organizationCredits.included.lead')}
      >
        <DataTable
          columns={columns}
          rows={credits.included}
          rowKey={(row) => row.meter}
          empty={{ title: t('organizationCredits.included.none') }}
        />
      </Section>
    </div>
  );
}
