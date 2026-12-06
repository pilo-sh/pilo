import { Button } from '@shadcnstack/react/components/button';
import { ChartColumn, Gauge, Plus } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDay, formatNumber } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { MeterSheet } from './MeterSheet';
import { NameCell } from './UsageParts';
import { USAGE_STEPS } from './usage.constants';
import { useMeters } from './usage.queries';
import type { UsageMeter } from './usage.types';

// What the product reports as usage: each meter with its description, unit and status. A meter
// only counts; what it costs is set in pricing versions. Meters are never deleted. The "new" and
// "edit" routes open the meter's sheet over this list.
export function MetersPage({ mode }: { mode: 'list' | 'new' | 'edit' }) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const params = useParams();
  const meters = useMeters();
  const list = routePath('meters');
  const editing =
    mode === 'edit' ? meters.data?.find((one) => one.key === params.meter) : undefined;

  // A read-only admin, or a meter that does not exist, goes back to the list.
  if (mode !== 'list' && !can) return <Navigate to={list} replace />;
  if (mode === 'edit' && meters.data && !editing) return <Navigate to={list} replace />;

  const close = () => void navigate(list);
  const addButton = can && (
    <Button asChild>
      <Link to={routePath('meterNew')}>
        <Plus aria-hidden="true" />
        {t('meters.add')}
      </Link>
    </Button>
  );

  return (
    <Page
      title={t('meters.title')}
      description={t('meters.lead')}
      actions={meters.data?.length ? addButton : undefined}
    >
      {meters.isError ? (
        <ErrorAlert error={meters.error} onRetry={() => void meters.refetch()} />
      ) : meters.data?.length === 0 ? (
        <MetersEmpty can={can} />
      ) : (
        <>
          <DataTable<UsageMeter>
            columns={[
              {
                id: 'meter',
                header: t('meters.meter'),
                cell: (meter) => (
                  <NameCell
                    icon={Gauge}
                    name={<span className="font-mono text-[13px]">{meter.key}</span>}
                    meta={
                      meter.description || (
                        <span className="italic">{t('meters.noDescription')}</span>
                      )
                    }
                  />
                ),
              },
              {
                id: 'unit',
                header: t('meters.unit'),
                className: 'w-36',
                cell: (meter) => <span className="font-mono text-[13px]">{meter.unit}</span>,
              },
              {
                id: 'activity',
                header: t('meters.activity'),
                numeric: true,
                className: 'w-44',
                cell: (meter) =>
                  meter.activity.events === 0 ? (
                    <span className="text-foreground-secondary">—</span>
                  ) : (
                    <span className="inline-flex flex-col items-end gap-0.5">
                      <span>
                        {formatNumber(locale, meter.activity.quantity)}{' '}
                        <span className="font-mono text-xs text-foreground-secondary">
                          {meter.unit}
                        </span>
                      </span>
                      <span className="text-xs text-foreground-secondary">
                        {t('meters.events', meter.activity.events, {
                          count: formatNumber(locale, meter.activity.events),
                        })}
                      </span>
                    </span>
                  ),
              },
              {
                id: 'last',
                header: t('meters.lastEvent'),
                className: 'hidden w-36 whitespace-nowrap md:table-cell',
                cell: (meter) => (
                  <span className="text-foreground-secondary tabular-nums">
                    {meter.activity.lastEventDay
                      ? formatDay(locale, meter.activity.lastEventDay)
                      : t('meters.never')}
                  </span>
                ),
              },
              {
                id: 'status',
                header: t('meters.status'),
                className: 'w-32',
                cell: (meter) => (
                  <StatusBadge tone={meter.active ? 'success' : 'neutral'}>
                    {t(meter.active ? 'meters.active' : 'meters.inactive')}
                  </StatusBadge>
                ),
              },
              ...(can
                ? [
                    {
                      id: 'actions',
                      header: <span className="sr-only">{t('meters.actions')}</span>,
                      className: 'w-20 text-right',
                      cell: (meter: UsageMeter) => (
                        <Link
                          to={routePath('meter', { meter: meter.key })}
                          className="text-sm font-medium text-brand-text hover:underline"
                          aria-label={t('meters.editNamed', { key: meter.key })}
                        >
                          {t('meters.edit')}
                        </Link>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={meters.data}
            rowKey={(meter) => meter.key}
            {...(can ? { rowHref: (meter) => routePath('meter', { meter: meter.key }) } : {})}
            empty={{ title: t('meters.empty.title') }}
          />
          {meters.data && (
            <p className="text-[13px] text-foreground-secondary">{t('meters.foot')}</p>
          )}
        </>
      )}
      {mode === 'new' && meters.data && <MeterSheet onClose={close} />}
      {editing && <MeterSheet key={editing.key} meter={editing} onClose={close} />}
    </Page>
  );
}

// No meter yet: what usage billing takes, in three steps, and the button that starts it.
function MetersEmpty({ can }: { can: boolean }) {
  const { t } = useI18n();
  return (
    <EmptyState
      icon={ChartColumn}
      title={t('meters.empty.title')}
      description={t('meters.empty.lead')}
      action={
        <div className="flex flex-col items-center gap-5">
          <ol className="flex flex-wrap justify-center gap-3">
            {USAGE_STEPS.map((step, index) => (
              <li
                key={step}
                className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-left"
              >
                <span
                  aria-hidden="true"
                  className="flex size-5 items-center justify-center rounded-full bg-muted text-xs font-medium text-foreground-secondary tabular-nums"
                >
                  {index + 1}
                </span>
                <span className="flex flex-col">
                  <span className="text-sm font-medium">
                    {t(`meters.empty.steps.${step}.title`)}
                  </span>
                  <span className="text-xs text-foreground-secondary">
                    {t(`meters.empty.steps.${step}.example`)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          {can && (
            <Button asChild>
              <Link to={routePath('meterNew')}>
                <Plus aria-hidden="true" />
                {t('meters.empty.add')}
              </Link>
            </Button>
          )}
        </div>
      }
    />
  );
}
