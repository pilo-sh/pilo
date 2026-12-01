import { Input } from '@shadcnstack/react/components/input';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { PLACEHOLDERS } from './organizations.constants';
import type { UrlField } from './organizations.types';

// A page of the customer's front an email links to, with its placeholders. Empty, the feature
// is off.
export function UrlTemplateRow<Key extends string>({
  id,
  field,
  value,
  onChange,
  invalid,
  readOnly,
}: {
  id: string;
  field: UrlField<Key>;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  readOnly: boolean;
}) {
  const { t } = useI18n();
  return (
    <FormRow
      id={id}
      label={t(`organizations.urls.${field.words}.label`)}
      description={t(`organizations.urls.${field.words}.hint`, PLACEHOLDERS)}
      error={invalid ? t(`organizations.urls.${field.words}.hint`, PLACEHOLDERS) : undefined}
    >
      <Input
        id={id}
        type="url"
        className="font-mono"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        placeholder={t(`organizations.urls.${field.words}.placeholder`, PLACEHOLDERS)}
        readOnly={readOnly}
        aria-invalid={invalid || undefined}
      />
    </FormRow>
  );
}
