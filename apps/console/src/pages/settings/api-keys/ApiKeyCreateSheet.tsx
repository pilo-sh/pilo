import { Input } from '@pilo/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@pilo/ui/components/native-select';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import {
  API_KEY_EXPIRIES,
  API_KEY_NAME_MAX_LENGTH,
  EMPTY_API_KEY_FORM,
} from './api-keys.constants';
import { ApiKeyScopesField } from './ApiKeyScopesField';
import { useCreateApiKey } from './api-keys.queries';
import { apiKeyExpiresAt, invalidRequest, tomorrow } from './api-keys.rules';
import type { ApiKeyExpiry, ApiKeyForm, CreatedApiKey } from './api-keys.types';

// Creating an API key: its name, the scopes it holds, by area with what each one allows, and when
// it expires. The name and the scopes can change later, the expiry cannot. The key created goes to
// the page, which shows its secret once.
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

      <ApiKeyScopesField scopes={form.scopes} onToggle={toggle} invalid={invalid('scopes')} />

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
