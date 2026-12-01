import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import {
  API_KEY_EXPIRIES,
  API_KEY_NAME_MAX_LENGTH,
  API_KEY_SCOPE_GROUPS,
  EMPTY_API_KEY_FORM,
} from './api-keys.constants';
import { useCreateApiKey } from './api-keys.queries';
import { apiKeyExpiresAt, invalidRequest, tomorrow } from './api-keys.rules';
import type { ApiKeyExpiry, ApiKeyForm, CreatedApiKey } from './api-keys.types';

// Creating an API key: its name, the scopes it holds, by area with what each one allows, and when
// it expires. None of them changes later. The key created goes to the page, which shows its
// secret once.
export function ApiKeyCreateSheet({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (key: CreatedApiKey) => void;
}) {
  const { t, locale } = useI18n();
  const create = useCreateApiKey();
  const [form, setForm] = useState<ApiKeyForm>(EMPTY_API_KEY_FORM);
  const [refusal, setRefusal] = useState<unknown>();
  const error = refusal ?? create.error;
  const invalid = (field: string) => invalidFields(error).includes(field) || undefined;
  const set = (patch: Partial<ApiKeyForm>) => setForm((current) => ({ ...current, ...patch }));

  const expiryLabel = (expiry: ApiKeyExpiry) =>
    expiry === 'never' || expiry === 'date'
      ? t(`apiKeyNew.expiries.${expiry}`)
      : t('apiKeyNew.expiries.days', Number(expiry));

  const toggle = (scope: string, checked: boolean) =>
    set({
      scopes: checked
        ? [...form.scopes, scope]
        : form.scopes.filter((granted) => granted !== scope),
    });

  const submit = () => {
    const name = form.name.trim();
    const expiresAt = apiKeyExpiresAt(form.expiry, form.date);
    const missing = [
      ...(name ? [] : ['name']),
      ...(form.scopes.length ? [] : ['scopes']),
      ...(form.expiry === 'date' && !expiresAt ? ['expiresAt'] : []),
    ];
    if (missing.length) {
      setRefusal(invalidRequest(missing));
      return;
    }
    setRefusal(undefined);
    create.mutate(
      { name, scopes: form.scopes, ...(expiresAt ? { expiresAt } : {}) },
      {
        onSuccess: (key) => {
          setForm(EMPTY_API_KEY_FORM);
          onCreated(key);
        },
      },
    );
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('apiKeyNew.title')}
      description={t('apiKeyNew.lead')}
      submitLabel={t('apiKeyNew.submit')}
      pending={create.isPending}
      error={error}
      onSubmit={submit}
    >
      <FormRow id="api-key-name" label={t('apiKeyNew.name')}>
        <Input
          id="api-key-name"
          value={form.name}
          onChange={(event) => set({ name: event.target.value })}
          maxLength={API_KEY_NAME_MAX_LENGTH}
          autoComplete="off"
          required
          autoFocus
          aria-invalid={invalid('name')}
        />
      </FormRow>

      <fieldset className="flex flex-col gap-4" aria-invalid={invalid('scopes')}>
        <legend className="mb-3 text-sm font-medium">{t('apiKeyNew.scopes')}</legend>
        {API_KEY_SCOPE_GROUPS.map((group) => (
          <div
            key={group.id}
            role="group"
            aria-labelledby={`api-key-area-${group.id}`}
            className="flex flex-col gap-2.5"
          >
            <p id={`api-key-area-${group.id}`} className="text-xs text-muted-foreground">
              {t(`apiKeyNew.areas.${group.id}`)}
            </p>
            {group.scopes.map((scope) => {
              const id = `api-key-scope-${scope}`;
              return (
                <div key={scope} className="flex items-start gap-2.5">
                  <Checkbox
                    id={id}
                    className="mt-0.5"
                    checked={form.scopes.includes(scope)}
                    onCheckedChange={(checked) => toggle(scope, checked)}
                    aria-describedby={`${id}-hint`}
                    aria-invalid={invalid('scopes')}
                  />
                  <label htmlFor={id} className="flex min-w-0 cursor-pointer flex-col gap-0.5">
                    <span className="font-mono text-xs">{scope}</span>
                    <span id={`${id}-hint`} className="text-xs text-muted-foreground">
                      {t(`apiKeyNew.scopeHints.${scope.replace('.', '_')}`)}
                    </span>
                  </label>
                </div>
              );
            })}
          </div>
        ))}
      </fieldset>

      <FormRow
        id="api-key-expiry"
        label={t('apiKeyNew.expires')}
        description={t('apiKeyNew.expiresHint')}
      >
        <NativeSelect
          id="api-key-expiry"
          className="w-full"
          value={form.expiry}
          onChange={(event) => set({ expiry: event.target.value as ApiKeyExpiry })}
        >
          {API_KEY_EXPIRIES.map((expiry) => (
            <NativeSelectOption key={expiry} value={expiry}>
              {expiryLabel(expiry)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
      {form.expiry === 'date' && (
        <FormRow id="api-key-date" label={t('apiKeyNew.date')}>
          <Input
            id="api-key-date"
            type="date"
            value={form.date}
            onChange={(event) => set({ date: event.target.value })}
            min={tomorrow()}
            lang={locale}
            required
            aria-invalid={invalid('expiresAt')}
          />
        </FormRow>
      )}
    </FormSheet>
  );
}
