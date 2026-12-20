import { TriangleAlert } from 'lucide-react';
import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCatalogFormat } from '../catalog.format';
import type {
  AllocationChange,
  CatalogAllocation,
  EntitlementChange,
  MigrationPreview,
} from '../catalog.types';

// What moving the chosen revisions' customers would do, before it is done: what changes from
// each revision (added +, removed −, changed from → to), how many subscriptions and purchases
// move, then who, with a warning where it would replace a change already scheduled.
export function MigrationPreviewPanel({ preview }: { preview: MigrationPreview }) {
  const { t, locale } = useI18n();
  const format = useCatalogFormat();
  const allocation = (one: CatalogAllocation) =>
    `${format.number(one.amount)} ${one.unit} · ${t(`productNew.allocations.cadences.${one.cadence}`).toLocaleLowerCase(locale)}`;
  const entitlementLine = (change: EntitlementChange) => {
    if (!change.from && change.to) return `+ ${change.key} : ${format.entitlementValue(change.to)}`;
    if (change.from && !change.to)
      return `− ${change.key} : ${format.entitlementValue(change.from)}`;
    return `${change.key} : ${change.from ? format.entitlementValue(change.from) : ''} → ${change.to ? format.entitlementValue(change.to) : ''}`;
  };
  const allocationLine = (change: AllocationChange) => {
    if (!change.from && change.to) return `+ ${allocation(change.to)}`;
    if (change.from && !change.to) return `− ${allocation(change.from)}`;
    return `${change.from ? allocation(change.from) : ''} → ${change.to ? allocation(change.to) : ''}`;
  };
  const replacing = preview.moves.filter((move) => move.replacesScheduledChange).length;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3 text-sm">
      <div className="flex flex-col gap-2">
        {preview.differences.map((difference) => {
          const lines = [
            ...difference.entitlements.map(entitlementLine),
            ...difference.allocations.map(allocationLine),
          ];
          return (
            <div key={difference.fromRevision} className="flex flex-col gap-0.5">
              <p className="font-medium">
                {t('moveCustomers.preview.from', { number: difference.fromRevision })}
              </p>
              {lines.length ? (
                <ul className="font-mono text-xs text-foreground-secondary">
                  {lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-foreground-secondary">
                  {t('moveCustomers.preview.same')}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <p className="font-medium">
        {t('moveCustomers.subscriptions', preview.subscriptions, {
          count: format.number(preview.subscriptions),
        })}
        ,{' '}
        {t('moveCustomers.purchases', preview.purchases, {
          count: format.number(preview.purchases),
        })}
      </p>
      {replacing > 0 && (
        <p className="flex items-start gap-1.5 text-xs text-warning-foreground">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {t('moveCustomers.preview.replacing', replacing, { count: replacing })}
        </p>
      )}
      {preview.moves.length > 0 && (
        <ul
          className="flex max-h-48 flex-col divide-y divide-border overflow-y-auto rounded-md border border-border bg-background"
          aria-label={t('moveCustomers.preview.who')}
        >
          {preview.moves.map((move) => (
            <li key={move.id} className="flex items-center justify-between gap-3 px-2.5 py-1.5">
              <EntityAvatar
                seed={move.organization.id}
                label={move.organization.name}
                imageUrl={move.organization.logoUrl}
                shape="square"
                size="sm"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{move.organization.name}</span>
                <span className="truncate text-xs text-foreground-secondary">
                  {t(`moveCustomers.preview.kinds.${move.kind}`)} ·{' '}
                  {t('products.revisionNumber', { number: move.fromRevision })} ·{' '}
                  {formatDate(locale, move.effectiveAt)}
                </span>
              </span>
              {move.replacesScheduledChange && (
                <span
                  className="flex shrink-0 items-center gap-1 text-xs text-warning-foreground"
                  title={t('moveCustomers.preview.replacesTitle')}
                >
                  <TriangleAlert className="size-3.5" aria-hidden="true" />
                  {t('moveCustomers.preview.replaces')}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {preview.truncated && (
        <p className="text-xs text-foreground-secondary">{t('moveCustomers.preview.truncated')}</p>
      )}
    </div>
  );
}
