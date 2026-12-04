import { Input } from '@shadcnstack/react/components/input';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';

// A recurring price's free trial, in days: empty for none. Changing it only affects later sales,
// and an organization gets one trial per product.
export function TrialField({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
}) {
  const { t } = useI18n();
  return (
    <FormRow
      id={id}
      label={
        <>
          {t('priceNew.trial')}
          <span className="font-normal text-foreground-secondary">{t('metadata.optional')}</span>
        </>
      }
      description={t('priceNew.trialHint')}
    >
      <div className="flex items-center gap-2">
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-24 tabular-nums"
          inputMode="numeric"
          autoComplete="off"
          placeholder="14"
          aria-invalid={invalid || undefined}
        />
        <span className="text-sm text-foreground-secondary">{t('priceNew.trialUnit')}</span>
      </div>
    </FormRow>
  );
}
