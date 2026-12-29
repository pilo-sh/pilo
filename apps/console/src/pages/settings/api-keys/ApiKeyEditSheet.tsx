import { Badge } from '@pilo/ui/components/badge';
import { Input } from '@pilo/ui/components/input';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { ApiKeyScopesField } from './ApiKeyScopesField';
import { API_KEY_NAME_MAX_LENGTH } from './api-keys.constants';
import { useUpdateApiKey } from './api-keys.queries';
import { invalidRequest, sameScopes, unofferedScopes } from './api-keys.rules';
import type { ApiKey } from './api-keys.types';

// Changing an active key's name and scopes in place: its secret, prefix and expiry stay, and it
// holds the new scopes from its next request. Only what changed is sent; scopes the picker does not
// offer are kept. The page mounts it per key, so the form starts from that key.
export function ApiKeyEditSheet({
  apiKey,
  onOpenChange,
}: {
  apiKey: ApiKey;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const update = useUpdateApiKey();
  const kept = unofferedScopes(apiKey.scopes);
  const [name, setName] = useState(apiKey.name);
  const [scopes, setScopes] = useState(() =>
    apiKey.scopes.filter((scope) => !kept.includes(scope)),
  );
  const [refusal, setRefusal] = useState<unknown>();
  const error = refusal ?? update.error;
  const invalid = (field: string) => invalidFields(error).includes(field) || undefined;

  const toggle = (scope: string, checked: boolean) =>
    setScopes((current) =>
      checked ? [...current, scope] : current.filter((granted) => granted !== scope),
    );

  const submit = () => {
    const trimmed = name.trim();
    const next = [...scopes, ...kept];
    const missing = [...(trimmed ? [] : ['name']), ...(next.length ? [] : ['scopes'])];
    if (missing.length) {
      setRefusal(invalidRequest(missing));
      return;
    }
    setRefusal(undefined);
    const changes = {
      ...(trimmed === apiKey.name ? {} : { name: trimmed }),
      ...(sameScopes(next, apiKey.scopes) ? {} : { scopes: next }),
    };
    if (Object.keys(changes).length === 0) {
      onOpenChange(false);
      return;
    }
    update.mutate({ id: apiKey.id, ...changes }, { onSuccess: () => onOpenChange(false) });
  };

  return (
    <FormSheet
      open
      onOpenChange={onOpenChange}
      title={t('apiKeyEdit.title', { name: apiKey.name })}
      description={t('apiKeyEdit.lead')}
      submitLabel={t('apiKeyEdit.submit')}
      pending={update.isPending}
      error={error}
      onSubmit={submit}
    >
      <FormRow id="api-key-name" label={t('apiKeyNew.name')}>
        <Input
          id="api-key-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={API_KEY_NAME_MAX_LENGTH}
          autoComplete="off"
          required
          aria-invalid={invalid('name')}
        />
      </FormRow>
      <ApiKeyScopesField scopes={scopes} onToggle={toggle} invalid={invalid('scopes')} />
      {kept.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium">{t('apiKeyEdit.kept')}</p>
          <ul className="flex flex-wrap gap-1.5">
            {kept.map((scope) => (
              <li key={scope}>
                <Badge variant="muted" size="sm" className="font-mono">
                  {scope}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </FormSheet>
  );
}
