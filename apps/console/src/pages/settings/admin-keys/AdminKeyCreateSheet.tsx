import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { API_KEY_EXPIRIES } from '../api-keys/api-keys.constants';
import { apiKeyExpiresAt, invalidRequest, tomorrow } from '../api-keys/api-keys.rules';
import type { ApiKeyExpiry } from '../api-keys/api-keys.types';
import { ADMIN_KEY_NAME_MAX_LENGTH, ADMIN_KEY_SCOPE_AREAS } from './admin-keys.constants';
import { useCreateAdminKey } from './admin-keys.queries';
import { emptyAdminKeyForm, scopesOf } from './admin-keys.rules';
import type { AdminKeyForm, AdminScopeLevel, CreatedAdminKey } from './admin-keys.types';

// Creating an admin API key (ADR-024): its name, what it may do in each area, and when it expires.
// It acts with your rights: never beyond your role, and only within what your role still allows
// each time it is used. The key created goes to the page, which shows its secret once.
export function AdminKeyCreateSheet({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (key: CreatedAdminKey) => void;
}) {
  const { t, locale } = useI18n();
  const create = useCreateAdminKey();
  const [form, setForm] = useState<AdminKeyForm>(emptyAdminKeyForm);
  const [refusal, setRefusal] = useState<unknown>();
  const error = refusal ?? create.error;
  const invalid = (field: string) => invalidFields(error).includes(field) || undefined;
  const set = (patch: Partial<AdminKeyForm>) => setForm((current) => ({ ...current, ...patch }));

  const expiryLabel = (expiry: ApiKeyExpiry) =>
    expiry === 'never' || expiry === 'date'
      ? t(`apiKeyNew.expiries.${expiry}`)
      : t('apiKeyNew.expiries.days', Number(expiry));

  const submit = () => {
    const name = form.name.trim();
    const scopes = scopesOf(form.levels);
    const expiresAt = apiKeyExpiresAt(form.expiry, form.date);
    const missing = [
      ...(name ? [] : ['name']),
      ...(scopes.length ? [] : ['scopes']),
      ...(form.expiry === 'date' && !expiresAt ? ['expiresAt'] : []),
    ];
    if (missing.length) {
      setRefusal(invalidRequest(missing));
      return;
    }
    setRefusal(undefined);
    create.mutate(
      { name, scopes, ...(expiresAt ? { expiresAt } : {}) },
      {
        onSuccess: (key) => {
          setForm(emptyAdminKeyForm());
          onCreated(key);
        },
      },
    );
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('adminKeys.new.title')}
      description={t('adminKeys.new.lead')}
      submitLabel={t('adminKeys.new.submit')}
      pending={create.isPending}
      error={error}
      onSubmit={submit}
    >
      <FormRow id="admin-key-name" label={t('apiKeyNew.name')}>
        <Input
          id="admin-key-name"
          value={form.name}
          onChange={(event) => set({ name: event.target.value })}
          maxLength={ADMIN_KEY_NAME_MAX_LENGTH}
          autoComplete="off"
          required
          autoFocus
          aria-invalid={invalid('name')}
        />
      </FormRow>

      <fieldset className="flex flex-col gap-3" aria-invalid={invalid('scopes')}>
        <legend className="mb-1 text-sm font-medium">{t('adminKeys.new.access')}</legend>
        <p className="text-xs text-foreground-secondary">{t('adminKeys.new.accessHint')}</p>
        {ADMIN_KEY_SCOPE_AREAS.map((area) => {
          const id = `admin-key-area-${area.id}`;
          return (
            <div key={area.id} className="flex items-center justify-between gap-3">
              <label htmlFor={id} className="text-sm">
                {t(`adminKeys.areas.${area.id}`)}
              </label>
              <NativeSelect
                id={id}
                className="w-44"
                value={form.levels[area.id] ?? 'none'}
                onChange={(event) =>
                  set({
                    levels: { ...form.levels, [area.id]: event.target.value as AdminScopeLevel },
                  })
                }
              >
                <NativeSelectOption value="none">{t('adminKeys.levels.none')}</NativeSelectOption>
                <NativeSelectOption value="read">{t('adminKeys.levels.read')}</NativeSelectOption>
                {area.write && (
                  <NativeSelectOption value="write">
                    {t('adminKeys.levels.write')}
                  </NativeSelectOption>
                )}
              </NativeSelect>
            </div>
          );
        })}
        <p className="text-xs text-foreground-secondary">{t('adminKeys.new.never')}</p>
      </fieldset>

      <FormRow
        id="admin-key-expiry"
        label={t('apiKeyNew.expires')}
        description={t('apiKeyNew.expiresHint')}
      >
        <NativeSelect
          id="admin-key-expiry"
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
        <FormRow id="admin-key-date" label={t('apiKeyNew.date')}>
          <Input
            id="admin-key-date"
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
