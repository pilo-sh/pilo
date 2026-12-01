import {
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
} from '@shadcnstack/react/components/tags-input';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useI18n } from '@/i18n/i18n';
import { CONDITION_SEPARATOR_KEYS, MAX_DIMENSIONS } from './usage.constants';
import { parseCondition } from './usage.rules';
import type { RuleCondition } from './usage.types';

function conditionLabel(condition: RuleCondition): string {
  return `${condition.key} = ${condition.value}`;
}

// A rule's conditions as tags: « key = value » typed then Enter (or a comma) adds one, Escape
// clears what is typed; a tag's × or Backspace removes one. A condition already on the rule
// replaces its value; what does not read « key = value » stays typed and is marked.
export function RuleConditions({
  conditions,
  row,
  onChange,
}: {
  conditions: readonly RuleCondition[];
  row: number;
  onChange: (conditions: RuleCondition[]) => void;
}) {
  const { t } = useI18n();
  const [typed, setTyped] = useState('');
  const [refused, setRefused] = useState(false);
  const labels = conditions.map(conditionLabel);

  const add = () => {
    if (!typed.trim()) return;
    const condition = parseCondition(typed);
    if (!condition) {
      setRefused(true);
      return;
    }
    onChange([...conditions.filter((one) => one.key !== condition.key), condition]);
    setTyped('');
    setRefused(false);
  };

  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (CONDITION_SEPARATOR_KEYS.includes(event.key)) {
      event.preventDefault();
      add();
    } else if (event.key === 'Escape' && typed) {
      event.preventDefault();
      event.stopPropagation();
      setTyped('');
      setRefused(false);
    }
  };

  return (
    <div className="flex min-w-56 flex-col gap-1">
      <TagsInput
        value={labels}
        onValueChange={(next) =>
          onChange(conditions.filter((one) => next.includes(conditionLabel(one))))
        }
        aria-invalid={refused || undefined}
        className="min-h-9"
      >
        {conditions.map((condition) => (
          <TagsInputItem
            key={condition.key}
            value={conditionLabel(condition)}
            className="font-mono"
          >
            <TagsInputItemText />
            <TagsInputItemDelete
              aria-label={t('pricingEditor.removeCondition', {
                condition: conditionLabel(condition),
                row,
              })}
            />
          </TagsInputItem>
        ))}
        {conditions.length < MAX_DIMENSIONS && (
          <TagsInputInput
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setRefused(false);
            }}
            onKeyDown={keyDown}
            onBlur={add}
            className="font-mono text-xs"
            placeholder={conditions.length ? '' : t('usageForms.conditionPlaceholder')}
            spellCheck={false}
            aria-label={t('pricingEditor.condition', { row })}
            aria-invalid={refused || undefined}
          />
        )}
      </TagsInput>
      {refused && <p className="text-xs text-destructive">{t('pricingEditor.conditionRefused')}</p>}
    </div>
  );
}
