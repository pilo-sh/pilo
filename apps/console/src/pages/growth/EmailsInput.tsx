import {
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
} from '@shadcnstack/react/components/tags-input';
import type { KeyboardEvent } from 'react';
import { useI18n } from '@/i18n/i18n';
import { EMAIL_SEPARATOR_KEYS } from './growth.constants';

// Addresses as tags: typed ones (pasted lists too) are added on Enter, space, comma, semicolon or
// leaving the field; Backspace in an empty field removes the last one. The parent flushes what is
// typed (flushEmails) and keeps what is not an address typed.
export function EmailsInput({
  id,
  emails,
  typed,
  onEmails,
  onTyped,
  onFlush,
  placeholder,
  label,
  describedby,
  invalid,
  disabled,
}: {
  id: string;
  emails: readonly string[];
  typed: string;
  onEmails: (emails: string[]) => void;
  onTyped: (typed: string) => void;
  onFlush: () => void;
  placeholder: string;
  label: string;
  describedby?: string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (EMAIL_SEPARATOR_KEYS.includes(event.key)) {
      event.preventDefault();
      onFlush();
    }
  };
  return (
    <TagsInput
      value={[...emails]}
      onValueChange={onEmails}
      disabled={disabled}
      aria-invalid={invalid || undefined}
    >
      {emails.map((email) => (
        <TagsInputItem key={email} value={email}>
          <TagsInputItemText />
          {!disabled && <TagsInputItemDelete aria-label={t('contact.notify.remove', { email })} />}
        </TagsInputItem>
      ))}
      {!disabled && (
        <TagsInputInput
          id={id}
          inputMode="email"
          value={typed}
          onChange={(event) => onTyped(event.target.value)}
          onKeyDown={keyDown}
          onBlur={onFlush}
          placeholder={placeholder}
          spellCheck={false}
          className="min-w-40"
          aria-label={label}
          aria-describedby={describedby}
          aria-invalid={invalid || undefined}
        />
      )}
    </TagsInput>
  );
}
