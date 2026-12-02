import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { Plus, X } from 'lucide-react';
import { useId } from 'react';
import { useI18n } from '@/i18n/i18n';
import {
  ALLOCATION_CADENCES,
  ALLOCATION_EXPIRATIONS,
  ALLOCATION_UNIT_SUGGESTIONS,
  ENTITLEMENT_CHOICES,
  ENTITLEMENT_TYPES,
} from '../catalog.constants';
import { emptyAllocation, emptyEntitlement, isCredits } from '../catalog.forms';
import type {
  AllocationCadence,
  AllocationExpiration,
  AllocationRow,
  EntitlementChoice,
  EntitlementRow,
  EntitlementType,
  GrantsForm,
} from '../catalog.types';

// What a revision gives, as rows to edit: its entitlements, then its allocations, each under its
// heading. A row the console or the API refused is marked (`entitlement-<i>`, `allocation-<i>`).
export function GrantsFields({
  value,
  onChange,
  refused,
  entitlementsLead,
}: {
  value: GrantsForm;
  onChange: (value: GrantsForm) => void;
  refused: readonly string[];
  entitlementsLead: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <fieldset className="flex flex-col gap-3 border-t border-border pt-5">
        <div className="flex flex-col gap-0.5">
          <legend className="text-sm font-semibold">{t('productNew.entitlements.title')}</legend>
          <p className="text-xs text-foreground-secondary">{entitlementsLead}</p>
        </div>
        <EntitlementRows
          rows={value.entitlements}
          onChange={(entitlements) => onChange({ ...value, entitlements })}
          refused={refused}
        />
      </fieldset>
      <fieldset className="flex flex-col gap-3 border-t border-border pt-5">
        <div className="flex flex-col gap-0.5">
          <legend className="text-sm font-semibold">{t('productNew.allocations.title')}</legend>
          <p className="text-xs text-foreground-secondary">{t('productNew.allocations.lead')}</p>
        </div>
        <AllocationRows
          rows={value.allocations}
          onChange={(allocations) => onChange({ ...value, allocations })}
          refused={refused}
        />
      </fieldset>
    </>
  );
}

function replaceAt<T>(rows: readonly T[], index: number, row: T): T[] {
  return rows.map((one, at) => (at === index ? row : one));
}

// One row per entitlement: a key with a limit (set, unlimited or increased) or a yes / no.
function EntitlementRows({
  rows,
  onChange,
  refused,
}: {
  rows: readonly EntitlementRow[];
  onChange: (rows: EntitlementRow[]) => void;
  refused: readonly string[];
}) {
  const { t } = useI18n();
  const update = (index: number, row: EntitlementRow) => onChange(replaceAt(rows, index, row));
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, index) => {
        const invalid = refused.includes(`entitlement-${index}`) || undefined;
        return (
          <div
            key={index}
            role="group"
            aria-label={t('productNew.entitlements.row', { number: index + 1 })}
            className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_auto]"
          >
            <Input
              value={row.key}
              onChange={(event) => update(index, { ...row, key: event.target.value })}
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
              placeholder={t('productNew.entitlements.keyPlaceholder')}
              aria-label={t('productNew.entitlements.key')}
              aria-invalid={invalid}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="sm:order-last"
              aria-label={t('productNew.entitlements.remove', { number: index + 1 })}
              onClick={() => onChange(rows.filter((_, at) => at !== index))}
            >
              <X aria-hidden="true" />
            </Button>
            <NativeSelect
              className="w-full"
              value={row.type}
              aria-label={t('productNew.entitlements.type')}
              onChange={(event) => {
                const type = event.target.value as EntitlementType;
                update(index, {
                  ...row,
                  type,
                  mode: 'SET',
                  value: type === 'boolean' ? 'true' : '',
                });
              }}
            >
              {ENTITLEMENT_TYPES.map((type) => (
                <NativeSelectOption key={type} value={type}>
                  {t(`productNew.entitlements.types.${type}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              className="w-full"
              value={row.mode}
              disabled={row.type === 'boolean'}
              aria-label={t('productNew.entitlements.mode')}
              onChange={(event) =>
                update(index, { ...row, mode: event.target.value as EntitlementChoice })
              }
            >
              {ENTITLEMENT_CHOICES.map((mode) => (
                <NativeSelectOption key={mode} value={mode}>
                  {t(`productNew.entitlements.modes.${mode}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {row.type === 'boolean' ? (
              <NativeSelect
                className="w-full"
                value={row.value}
                aria-label={t('productNew.entitlements.value')}
                onChange={(event) => update(index, { ...row, value: event.target.value })}
              >
                <NativeSelectOption value="true">
                  {t('productNew.entitlements.yes')}
                </NativeSelectOption>
                <NativeSelectOption value="false">
                  {t('productNew.entitlements.no')}
                </NativeSelectOption>
              </NativeSelect>
            ) : row.mode === 'UNLIMITED' ? (
              <span className="px-1 text-sm text-muted-foreground">∞</span>
            ) : (
              <Input
                value={row.value}
                onChange={(event) => update(index, { ...row, value: event.target.value })}
                inputMode="numeric"
                autoComplete="off"
                placeholder={row.mode === 'INCREMENT' ? '+ 1' : '0'}
                aria-label={t('productNew.entitlements.value')}
                aria-invalid={invalid}
              />
            )}
          </div>
        );
      })}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-fit"
        onClick={() => onChange([...rows, emptyEntitlement()])}
      >
        <Plus aria-hidden="true" />
        {t('productNew.entitlements.add')}
      </Button>
    </div>
  );
}

// Credits or a meter's quantity granted on a cadence. Credits expire at the end of the period,
// never, or after some days; a meter's quantity does not expire.
function AllocationRows({
  rows,
  onChange,
  refused,
}: {
  rows: readonly AllocationRow[];
  onChange: (rows: AllocationRow[]) => void;
  refused: readonly string[];
}) {
  const { t } = useI18n();
  const units = useId();
  const update = (index: number, row: AllocationRow) => onChange(replaceAt(rows, index, row));
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, index) => {
        const invalid = refused.includes(`allocation-${index}`) || undefined;
        return (
          <div
            key={index}
            role="group"
            aria-label={t('productNew.allocations.row', { number: index + 1 })}
            className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_auto]"
          >
            <Input
              value={row.unit}
              onChange={(event) => update(index, { ...row, unit: event.target.value })}
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
              list={units}
              aria-label={t('productNew.allocations.unit')}
              aria-invalid={invalid}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="sm:order-last"
              aria-label={t('productNew.allocations.remove', { number: index + 1 })}
              onClick={() => onChange(rows.filter((_, at) => at !== index))}
            >
              <X aria-hidden="true" />
            </Button>
            <Input
              value={row.amount}
              onChange={(event) => update(index, { ...row, amount: event.target.value })}
              inputMode="numeric"
              autoComplete="off"
              placeholder="10000"
              aria-label={t('productNew.allocations.amount')}
              aria-invalid={invalid}
            />
            <NativeSelect
              className="w-full"
              value={row.cadence}
              aria-label={t('productNew.allocations.cadence')}
              onChange={(event) =>
                update(index, { ...row, cadence: event.target.value as AllocationCadence })
              }
            >
              {ALLOCATION_CADENCES.map((cadence) => (
                <NativeSelectOption key={cadence} value={cadence}>
                  {t(`productNew.allocations.cadences.${cadence}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {isCredits(row.unit) ? (
              <div className="flex items-center gap-2">
                <NativeSelect
                  className="w-full"
                  value={row.expiration}
                  aria-label={t('productNew.allocations.expiration')}
                  onChange={(event) =>
                    update(index, {
                      ...row,
                      expiration: event.target.value as AllocationExpiration,
                    })
                  }
                >
                  {ALLOCATION_EXPIRATIONS.map((expiration) => (
                    <NativeSelectOption key={expiration} value={expiration}>
                      {t(`productNew.allocations.expirations.${expiration}`)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                {row.expiration === 'after' && (
                  <Input
                    value={row.days}
                    onChange={(event) => update(index, { ...row, days: event.target.value })}
                    className="w-20 shrink-0"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={t('productNew.allocations.days')}
                    aria-label={t('productNew.allocations.days')}
                    aria-invalid={invalid}
                  />
                )}
              </div>
            ) : (
              <span className="px-1 text-xs text-foreground-secondary">
                {t('productNew.allocations.meterNoExpiry')}
              </span>
            )}
          </div>
        );
      })}
      <datalist id={units}>
        {ALLOCATION_UNIT_SUGGESTIONS.map((unit) => (
          <option key={unit} value={unit} />
        ))}
      </datalist>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-fit"
        onClick={() => onChange([...rows, emptyAllocation()])}
      >
        <Plus aria-hidden="true" />
        {t('productNew.allocations.add')}
      </Button>
    </div>
  );
}
