import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { errorKey } from '@/lib/errors';
import { priceLabel } from './payments.helpers';
import type { PriceRow, PublicationReport } from './payments.types';

// What publishing the catalog did: how many prices were published, already were, were left as
// they are (linked by hand) or failed, then each failure with its reason. A run that failed
// somewhere is worth running again once the cause is fixed: it is idempotent.
export function PublicationReportAlert({
  report,
  rows,
  provider,
}: {
  report: PublicationReport;
  rows: readonly PriceRow[];
  provider: string;
}) {
  const { t, locale } = useI18n();
  const { counts } = report;
  const failures = report.items.filter((item) => item.outcome === 'FAILED');
  const summary = [
    t('payments.publication.published', counts.published),
    counts.unchanged ? t('payments.publication.unchanged', counts.unchanged) : '',
    counts.skipped ? t('payments.publication.skipped', counts.skipped) : '',
    counts.failed ? t('payments.publication.failed', counts.failed) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Alert variant={failures.length ? 'warning' : 'success'} role="status">
      <AlertTitle className="line-clamp-none">{summary}</AlertTitle>
      {failures.length > 0 && (
        <AlertDescription>
          <ul className="flex list-disc flex-col gap-1 pl-4">
            {failures.map((item) => {
              const row = rows.find((one) => one.price.id === item.catalogPriceId);
              const error = new ApiError({ status: 0, code: item.error?.code, fields: [] });
              return (
                <li key={item.catalogPriceId}>
                  {t('payments.publication.failure', {
                    price: row
                      ? `${row.productName} · ${priceLabel(t, locale, row.price)}`
                      : item.catalogPriceId,
                    reason: t(errorKey(error), { provider }),
                  })}
                </li>
              );
            })}
          </ul>
        </AlertDescription>
      )}
    </Alert>
  );
}
