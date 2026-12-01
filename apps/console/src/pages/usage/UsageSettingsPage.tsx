import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { useCan } from '@/lib/roles';
import {
  DURATION_UNIT_ORDER,
  RESERVATION_POLICIES,
  USAGE_UNIT_NAME_MAX_LENGTH,
} from './usage.constants';
import { useSaveUsageSettings, useUsageSettings } from './usage.queries';
import {
  debtLimitValid,
  decimal,
  durationForm,
  durationSeconds,
  reservationProblems,
  unitNameValid,
} from './usage.rules';
import type {
  DurationForm,
  ReservationField,
  ReservationPolicy,
  UsageSettings,
} from './usage.types';

// How credits are named and spent, read by every role: three cards, each saving only its own
// fields. A read-only admin sees them without Save.
export function UsageSettingsPage() {
  const { t } = useI18n();
  const settings = useUsageSettings();
  return (
    // A settings form reads best in a narrow column, centred like the design.
    <div className="mx-auto w-full max-w-3xl">
      <Page title={t('usageSettings.title')} description={t('usageSettings.lead')}>
        <div className="flex flex-col gap-5">
          <QueryState query={settings}>
            {(stored) => (
              <>
                <CreditsCard stored={stored} />
                <PolicyCard stored={stored} />
                <ReservationsCard stored={stored} />
              </>
            )}
          </QueryState>
        </div>
      </Page>
    </div>
  );
}

// The name customers see for their balance.
function CreditsCard({ stored }: { stored: UsageSettings }) {
  const { t } = useI18n();
  const can = useCan('write');
  const save = useSaveUsageSettings();
  const [unitName, setUnitName] = useState(stored.unitName);
  const [checked, setChecked] = useState(false);
  const invalid =
    (checked && !unitNameValid(unitName)) || invalidFields(save.error).includes('unitName');
  const dirty = unitName.trim() !== stored.unitName;
  return (
    <SettingsCard
      title={t('usageSettings.credits.title')}
      description={t('usageSettings.credits.lead')}
      dirty={dirty}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      {...(can
        ? {
            onSubmit: () => {
              setChecked(true);
              if (unitNameValid(unitName)) save.mutate({ unitName: unitName.trim() });
            },
          }
        : {})}
    >
      <FormRow
        id="usage-unit"
        label={t('usageSettings.credits.unitName')}
        error={invalid ? t('usageForms.unitName') : undefined}
      >
        <Input
          id="usage-unit"
          value={unitName}
          onChange={(event) => setUnitName(event.target.value)}
          maxLength={USAGE_UNIT_NAME_MAX_LENGTH}
          autoComplete="off"
          disabled={!can}
          aria-invalid={invalid || undefined}
        />
      </FormRow>
    </SettingsCard>
  );
}

// What a reservation asking for more than the balance meets: a refusal, or a debt up to a limit.
function PolicyCard({ stored }: { stored: UsageSettings }) {
  const { t } = useI18n();
  const can = useCan('write');
  const save = useSaveUsageSettings();
  const [policy, setPolicy] = useState<ReservationPolicy>(stored.reservationPolicy);
  const [debtLimit, setDebtLimit] = useState(String(stored.debtLimit));
  const [checked, setChecked] = useState(false);
  const invalid =
    (checked && !debtLimitValid(debtLimit)) || invalidFields(save.error).includes('debtLimit');
  const debtChanged = debtLimitValid(debtLimit)
    ? decimal(debtLimit) !== stored.debtLimit
    : debtLimit.trim() !== String(stored.debtLimit);
  const dirty = policy !== stored.reservationPolicy || debtChanged;

  const submit = () => {
    setChecked(true);
    if (!debtLimitValid(debtLimit)) return;
    save.mutate({
      ...(policy !== stored.reservationPolicy ? { reservationPolicy: policy } : {}),
      ...(debtChanged ? { debtLimit: decimal(debtLimit) } : {}),
    });
  };

  return (
    <SettingsCard
      title={t('usageSettings.policy.title')}
      description={t('usageSettings.policy.lead')}
      dirty={dirty}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      {...(can ? { onSubmit: submit } : {})}
    >
      <ChoiceboxGroup
        label={t('usageSettings.policy.title')}
        value={policy}
        onValueChange={(value) => setPolicy(value as ReservationPolicy)}
        disabled={!can}
        className="flex-col"
      >
        {RESERVATION_POLICIES.map((one) => (
          <Choicebox
            key={one}
            value={one}
            indicator
            description={
              one === 'ALLOW_DEBT' && policy === 'ALLOW_DEBT' ? (
                <span className="flex flex-col gap-2.5">
                  <span>{t(`usageSettings.policy.${one}.lead`)}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span id="usage-debt-label">{t('usageSettings.policy.debtLimit')}</span>
                    <Input
                      id="usage-debt"
                      value={debtLimit}
                      onChange={(event) => setDebtLimit(event.target.value)}
                      inputMode="decimal"
                      autoComplete="off"
                      className="w-28 text-foreground tabular-nums"
                      disabled={!can}
                      aria-labelledby="usage-debt-label"
                      aria-describedby={invalid ? 'usage-debt-error' : undefined}
                      aria-invalid={invalid || undefined}
                    />
                    <span>{stored.unitName}</span>
                  </span>
                  {invalid && (
                    <span id="usage-debt-error" className="text-destructive" role="alert">
                      {t('usageForms.debtLimit')}
                    </span>
                  )}
                </span>
              ) : (
                t(`usageSettings.policy.${one}.lead`)
              )
            }
          >
            {t(`usageSettings.policy.${one}.title`)}
          </Choicebox>
        ))}
      </ChoiceboxGroup>
      <p className="text-xs text-muted-foreground">{t('usageSettings.policy.after')}</p>
    </SettingsCard>
  );
}

// How long credits stay held for an operation in progress.
function ReservationsCard({ stored }: { stored: UsageSettings }) {
  const { t } = useI18n();
  const can = useCan('write');
  const save = useSaveUsageSettings();
  const [defaultTtl, setDefaultTtl] = useState(() =>
    durationForm(stored.reservationDefaultTtlSeconds),
  );
  const [maxTtl, setMaxTtl] = useState(() => durationForm(stored.reservationMaxTtlSeconds));
  const [checked, setChecked] = useState(false);
  const problems = reservationProblems(defaultTtl, maxTtl);
  const refused = new Set<string>([
    ...(checked ? problems : []),
    ...invalidFields(save.error).flatMap((field) =>
      field === 'reservationDefaultTtlSeconds'
        ? ['defaultTtl']
        : field === 'reservationMaxTtlSeconds'
          ? ['maxTtl']
          : [],
    ),
  ]);
  const low = durationSeconds(defaultTtl);
  const high = durationSeconds(maxTtl);
  const dirty =
    low !== stored.reservationDefaultTtlSeconds || high !== stored.reservationMaxTtlSeconds;

  const submit = () => {
    setChecked(true);
    if (problems.length || low === undefined || high === undefined) return;
    save.mutate({
      ...(low !== stored.reservationDefaultTtlSeconds ? { reservationDefaultTtlSeconds: low } : {}),
      ...(high !== stored.reservationMaxTtlSeconds ? { reservationMaxTtlSeconds: high } : {}),
    });
  };

  const fieldError = (field: Exclude<ReservationField, 'defaultOverMax'>) => {
    if (refused.has(field)) return t('usageSettings.reservations.hint');
    if (refused.has('defaultOverMax')) return t('usageSettings.defaultOverMax');
    return undefined;
  };

  const durationRow = (
    field: Exclude<ReservationField, 'defaultOverMax'>,
    value: DurationForm,
    onChange: (next: DurationForm) => void,
  ) => {
    const error = fieldError(field);
    return (
      <FormRow id={`usage-${field}`} label={t(`usageSettings.reservations.${field}`)} error={error}>
        <div className="flex gap-2">
          <Input
            id={`usage-${field}`}
            value={value.amount}
            onChange={(event) => onChange({ ...value, amount: event.target.value })}
            inputMode="numeric"
            autoComplete="off"
            className="min-w-0 flex-1 tabular-nums"
            disabled={!can}
            aria-invalid={error ? true : undefined}
          />
          <NativeSelect
            className="w-32 shrink-0 [&>select]:w-full"
            value={value.unit}
            disabled={!can}
            onChange={(event) =>
              onChange({ ...value, unit: event.target.value as DurationForm['unit'] })
            }
            aria-label={t('usageSettings.reservations.unit', {
              field: t(`usageSettings.reservations.${field}`),
            })}
          >
            {DURATION_UNIT_ORDER.map((unit) => (
              <NativeSelectOption key={unit} value={unit}>
                {t(`usageSettings.units.${unit}`, Number(value.amount) || 0)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </FormRow>
    );
  };

  return (
    <SettingsCard
      title={t('usageSettings.reservations.title')}
      description={t('usageSettings.reservations.lead')}
      dirty={dirty}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      {...(can ? { onSubmit: submit } : {})}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {durationRow('defaultTtl', defaultTtl, setDefaultTtl)}
        {durationRow('maxTtl', maxTtl, setMaxTtl)}
      </div>
      <p className="text-xs text-muted-foreground">{t('usageSettings.reservations.hint')}</p>
    </SettingsCard>
  );
}
