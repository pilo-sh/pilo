import { Input } from '@shadcnstack/react/components/input';
import { Switch } from '@shadcnstack/react/components/switch';
import { Textarea } from '@shadcnstack/react/components/textarea';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import {
  METER_DESCRIPTION_MAX_LENGTH,
  METER_KEY_MAX_LENGTH,
  METER_UNIT_MAX_LENGTH,
} from './usage.constants';
import { useCreateMeter, useUpdateMeter } from './usage.queries';
import { meterProblems } from './usage.rules';
import type { MeterEditInput, UsageMeter } from './usage.types';

// A meter in a sheet over the meters. A new one: its key and unit (both fixed) and a
// description. An existing one: its description, and whether it is active (an inactive meter
// refuses new events). Saving nothing changed just closes.
export function MeterSheet({ meter, onClose }: { meter?: UsageMeter; onClose: () => void }) {
  const { t } = useI18n();
  const create = useCreateMeter();
  const update = useUpdateMeter();
  const [key, setKey] = useState('');
  const [unit, setUnit] = useState('');
  const [description, setDescription] = useState(meter?.description ?? '');
  const [active, setActive] = useState(meter?.active ?? true);
  const [refused, setRefused] = useState<string[]>([]);
  const mutation = meter ? update : create;
  const error = mutation.error;
  const serverRefused =
    error instanceof ApiError && error.code === 'METER_KEY_TAKEN' ? ['key'] : invalidFields(error);
  const marked = new Set([...refused, ...serverRefused]);

  const submit = () => {
    const problems = meterProblems({ key, unit, description }, !meter);
    setRefused(problems);
    if (problems.length) return;
    const text = description.trim() || null;
    if (meter) {
      const input: MeterEditInput = {};
      if (text !== meter.description) input.description = text;
      if (active !== meter.active) input.active = active;
      if (!Object.keys(input).length) {
        onClose();
        return;
      }
      update.mutate({ key: meter.key, input }, { onSuccess: onClose });
    } else {
      create.mutate(
        { key: key.trim(), unit: unit.trim(), description: text },
        { onSuccess: onClose },
      );
    }
  };

  return (
    <FormSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={meter ? meter.key : t('meterSheet.newTitle')}
      description={meter ? t('meterSheet.editLead', { unit: meter.unit }) : t('meterSheet.newLead')}
      submitLabel={t(meter ? 'meterSheet.save' : 'meterSheet.create')}
      pending={mutation.isPending}
      error={error}
      onSubmit={submit}
    >
      {!meter && (
        <div className="grid grid-cols-2 gap-3">
          <FormRow
            id="meter-key"
            label={t('meterSheet.key')}
            error={marked.has('key') ? t('usageForms.meterKey') : undefined}
          >
            <Input
              id="meter-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              className="font-mono"
              maxLength={METER_KEY_MAX_LENGTH}
              autoComplete="off"
              spellCheck={false}
              placeholder="api.calls"
              aria-describedby="meter-key-hint"
              aria-invalid={marked.has('key') || undefined}
            />
          </FormRow>
          <FormRow
            id="meter-unit"
            label={t('meterSheet.unit')}
            error={marked.has('unit') ? t('usageForms.meterUnit') : undefined}
          >
            <Input
              id="meter-unit"
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
              className="font-mono"
              maxLength={METER_UNIT_MAX_LENGTH}
              autoComplete="off"
              spellCheck={false}
              placeholder="call"
              aria-describedby="meter-key-hint"
              aria-invalid={marked.has('unit') || undefined}
            />
          </FormRow>
          <p id="meter-key-hint" className="col-span-2 text-xs text-foreground-secondary">
            {t('meterSheet.keyHint')}
          </p>
        </div>
      )}
      <FormRow
        id="meter-description"
        label={t('meterSheet.description')}
        description={t('meterSheet.descriptionHint')}
        error={marked.has('description') ? t('usageForms.meterDescription') : undefined}
      >
        <Textarea
          id="meter-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={METER_DESCRIPTION_MAX_LENGTH}
          className="min-h-20"
          aria-invalid={marked.has('description') || undefined}
        />
      </FormRow>
      {meter && (
        <div className="flex items-start gap-3 border-t border-border pt-4">
          <Switch
            checked={active}
            onCheckedChange={setActive}
            aria-labelledby="meter-active"
            aria-describedby="meter-active-hint"
          />
          <div className="flex flex-col gap-0.5">
            <p id="meter-active" className="text-sm font-medium">
              {t('meterSheet.active')}
            </p>
            <p id="meter-active-hint" className="text-xs text-foreground-secondary">
              {t('meterSheet.activeHint')}
            </p>
          </div>
        </div>
      )}
    </FormSheet>
  );
}
