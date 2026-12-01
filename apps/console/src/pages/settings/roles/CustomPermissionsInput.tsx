import {
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
} from '@shadcnstack/react/components/tags-input';
import { useI18n } from '@/i18n/i18n';
import { PERMISSION_SEPARATOR_KEYS } from './roles.constants';
import { commitPermission } from './roles.form';

// The permissions of the customer's own product, written `prefix:name`: Enter, a comma, a space or
// leaving the field adds the one typed; Backspace in an empty field takes the last one back.
export function CustomPermissionsInput({
  id,
  value,
  onChange,
  draft,
  onDraftChange,
  wrong,
  onWrongChange,
  invalid,
}: {
  id: string;
  value: readonly string[];
  onChange: (permissions: string[]) => void;
  draft: string;
  onDraftChange: (draft: string) => void;
  wrong: boolean;
  onWrongChange: (wrong: boolean) => void;
  invalid: boolean;
}) {
  const { t } = useI18n();
  const commit = () => {
    const result = commitPermission(draft, value);
    if (!result.ok) {
      onWrongChange(true);
      return;
    }
    onChange(result.permissions);
    onDraftChange('');
    onWrongChange(false);
  };
  return (
    <TagsInput
      value={[...value]}
      onValueChange={onChange}
      aria-invalid={wrong || invalid || undefined}
    >
      {value.map((permission) => (
        <TagsInputItem key={permission} value={permission} className="font-mono">
          <TagsInputItemText />
          <TagsInputItemDelete
            aria-label={t('memberRoles.sheet.removePermission', { permission })}
          />
        </TagsInputItem>
      ))}
      <TagsInputInput
        id={id}
        value={draft}
        onChange={(event) => {
          onDraftChange(event.target.value);
          onWrongChange(false);
        }}
        onBlur={commit}
        placeholder={t('memberRoles.sheet.customPlaceholder')}
        autoCapitalize="off"
        spellCheck={false}
        className="min-w-32 font-mono"
        aria-invalid={wrong || invalid || undefined}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || PERMISSION_SEPARATOR_KEYS.includes(event.key)) {
            if (draft.trim()) {
              event.preventDefault();
              commit();
            } else if (event.key !== 'Enter') {
              event.preventDefault();
            }
          } else if (event.key === 'Backspace' && !draft && value.length) {
            event.preventDefault();
            onDraftChange(value.at(-1) ?? '');
            onChange(value.slice(0, -1));
          }
        }}
      />
    </TagsInput>
  );
}
