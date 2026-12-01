import {
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
} from '@shadcnstack/react/components/tags-input';
import { useState } from 'react';
import { useI18n } from '@/i18n/i18n';
import { OIDC_MAX_SCOPES, SCOPE_SEPARATOR_KEYS } from './identity.constants';

// An OIDC provider's scopes, typed one by one: Enter, a space, a comma or leaving the field adds
// the one typed; Backspace in the empty field takes the last one back.
export function ScopesInput({
  id,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string;
  value: readonly string[];
  onChange: (scopes: string[]) => void;
  invalid: boolean;
  describedBy?: string;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState('');
  const add = () => {
    const scope = draft.trim();
    if (scope && !value.includes(scope) && value.length < OIDC_MAX_SCOPES) {
      onChange([...value, scope]);
    }
    setDraft('');
  };
  return (
    <TagsInput
      value={[...value]}
      onValueChange={onChange}
      max={OIDC_MAX_SCOPES}
      aria-invalid={invalid || undefined}
    >
      {value.map((scope) => (
        <TagsInputItem key={scope} value={scope} className="font-mono">
          <TagsInputItemText />
          <TagsInputItemDelete aria-label={t('identity.provider.removeScope', { scope })} />
        </TagsInputItem>
      ))}
      <TagsInputInput
        id={id}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={add}
        placeholder={t('identity.provider.addScope')}
        spellCheck={false}
        className="font-mono"
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || SCOPE_SEPARATOR_KEYS.includes(event.key)) {
            if (draft.trim() || event.key !== 'Enter') event.preventDefault();
            add();
          } else if (event.key === 'Backspace' && !draft && value.length) {
            event.preventDefault();
            onChange(value.slice(0, -1));
          }
        }}
      />
    </TagsInput>
  );
}
