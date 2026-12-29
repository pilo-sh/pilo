import { Checkbox } from '@pilo/ui/components/checkbox';
import { useI18n } from '@/i18n/i18n';
import { API_KEY_SCOPE_GROUPS } from './api-keys.constants';

// The runtime scopes a key may hold, by area, each with what it allows: the create and edit sheets'
// picker.
export function ApiKeyScopesField({
  scopes,
  onToggle,
  invalid,
}: {
  scopes: readonly string[];
  onToggle: (scope: string, checked: boolean) => void;
  invalid?: true;
}) {
  const { t } = useI18n();
  return (
    <fieldset className="flex flex-col gap-4" aria-invalid={invalid}>
      <legend className="mb-3 text-sm font-medium">{t('apiKeyNew.scopes')}</legend>
      {API_KEY_SCOPE_GROUPS.map((group) => (
        <div
          key={group.id}
          role="group"
          aria-labelledby={`api-key-area-${group.id}`}
          className="flex flex-col gap-2.5"
        >
          <p id={`api-key-area-${group.id}`} className="text-xs font-medium">
            {t(`apiKeyNew.areas.${group.id}`)}
          </p>
          {group.scopes.map((scope) => {
            const id = `api-key-scope-${scope}`;
            return (
              <div key={scope} className="flex items-start gap-2.5">
                <Checkbox
                  id={id}
                  className="mt-0.5"
                  checked={scopes.includes(scope)}
                  onCheckedChange={(checked) => onToggle(scope, checked)}
                  aria-describedby={`${id}-hint`}
                  aria-invalid={invalid}
                />
                <label htmlFor={id} className="flex min-w-0 cursor-pointer flex-col gap-0.5">
                  <span className="font-mono text-xs">{scope}</span>
                  <span id={`${id}-hint`} className="text-xs text-foreground-secondary">
                    {t(`apiKeyNew.scopeHints.${scope.replace('.', '_')}`)}
                  </span>
                </label>
              </div>
            );
          })}
        </div>
      ))}
    </fieldset>
  );
}
