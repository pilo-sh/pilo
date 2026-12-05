import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { useI18n } from '@/i18n/i18n';
import { FormProblem } from '../CatalogParts';
import { MIGRATION_TIMINGS } from '../catalog.constants';
import { useMigrateRevision, useMigrationPreview } from '../catalog.queries';
import type { CatalogProduct, MigrationResult, MigrationTiming } from '../catalog.types';
import { MigrationPreviewPanel } from './MigrationPreviewPanel';

// Moving the customers of earlier revisions to the current one, once confirmed: they get what it
// gives, their price does not change. Now (allocations adjust, credits already granted this period
// are not granted twice) or at the end of each period (one-time purchases stay on their revision).
// A preview, read again as the choice changes, says what changes and who moves before confirming.
export function MoveCustomersDialog({
  product,
  from,
  onClose,
}: {
  product: CatalogProduct;
  // The revision the dialog was opened from; undefined while closed.
  from: number | undefined;
  onClose: (moved?: MigrationResult & { to: number }) => void;
}) {
  const { t } = useI18n();
  const migrate = useMigrateRevision(product.key);
  const to = product.currentRevision;
  const earlier = product.revisions
    .map((revision) => revision.number)
    .filter((number) => number !== to)
    .toSorted((a, b) => b - a);
  const [chosen, setChosen] = useState<number[]>(from === undefined ? [] : [from]);
  const [timing, setTiming] = useState<MigrationTiming>('IMMEDIATE');
  const [noneChosen, setNoneChosen] = useState(false);
  const input = { to, fromRevisions: chosen.toSorted((a, b) => a - b), effective: timing };
  const preview = useMigrationPreview(product.key, input);
  const moving = preview.data ? preview.data.subscriptions + preview.data.purchases : 0;

  const pick = (number: number, checked: boolean) => {
    setNoneChosen(false);
    setChosen((current) =>
      checked ? [...current, number] : current.filter((one) => one !== number),
    );
  };
  const confirm = () => {
    if (!chosen.length) {
      setNoneChosen(true);
      return;
    }
    migrate.mutate(input, { onSuccess: (result) => onClose({ ...result, to }) });
  };

  return (
    <ConfirmDialog
      open={from !== undefined}
      onOpenChange={(open) => !open && onClose()}
      title={t('moveCustomers.title', { number: to })}
      description={t('moveCustomers.lead', { number: to })}
      confirmLabel={
        preview.data && chosen.length
          ? t('moveCustomers.submitCount', moving, { count: moving })
          : t('moveCustomers.submit')
      }
      pending={migrate.isPending}
      confirmDisabled={chosen.length > 0 && (preview.isFetching || moving === 0)}
      error={migrate.error ?? preview.error}
      onConfirm={confirm}
    >
      <div className="flex flex-col gap-4">
        <FormProblem message={noneChosen ? t('moveCustomers.noneChosen') : undefined} />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t('moveCustomers.from')}</legend>
          {earlier.map((number) => (
            <label key={number} className="flex items-center gap-2.5 text-sm">
              <Checkbox
                checked={chosen.includes(number)}
                onCheckedChange={(checked) => pick(number, checked)}
              />
              {t('products.revisionNumber', { number })}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-2">
          <p id="move-timing" className="text-sm font-medium">
            {t('moveCustomers.when')}
          </p>
          <ChoiceboxGroup
            labelledby="move-timing"
            value={timing}
            onValueChange={(value) => setTiming(value as MigrationTiming)}
            className="flex-col"
          >
            {MIGRATION_TIMINGS.map((one) => (
              <Choicebox
                key={one}
                value={one}
                indicator
                description={t(`moveCustomers.timings.${one}.lead`)}
              >
                {t(`moveCustomers.timings.${one}.title`)}
              </Choicebox>
            ))}
          </ChoiceboxGroup>
        </div>
        {chosen.length > 0 && preview.data && <MigrationPreviewPanel preview={preview.data} />}
      </div>
    </ConfirmDialog>
  );
}
