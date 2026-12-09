import { CopyButton } from '@shadcnstack/react/components/copy-button';
import { Input } from '@shadcnstack/react/components/input';
import { Switch } from '@shadcnstack/react/components/switch';
import { Textarea } from '@shadcnstack/react/components/textarea';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import {
  APPLE_ID_LENGTH,
  GITLAB_DEFAULT_ISSUER,
  MICROSOFT_DEFAULT_TENANT,
  PROVIDER_FIELDS,
} from './identity.constants';
import { ScopesInput } from './ScopesInput';
import type { OAuthProvider, OAuthProviderForm, OAuthProviderType } from './identity.types';

// The fields of a provider's sheet, those of its service only: the client registered there, the
// page of the product the sign-in returns to, the button label and whether it is offered. A stored
// secret is never shown: typing one replaces it.
export function ProviderFields({
  type,
  stored,
  form,
  onChange,
  refused,
  unreachable,
}: {
  type: OAuthProviderType;
  stored?: OAuthProvider;
  form: OAuthProviderForm;
  onChange: (form: OAuthProviderForm) => void;
  refused: readonly string[];
  // The addresses the API may not connect to: said under their field.
  unreachable: readonly string[];
}) {
  const { t } = useI18n();
  const shows = (field: string) => (PROVIDER_FIELDS[type] as readonly string[]).includes(field);
  const invalid = (field: string) => refused.includes(field) || undefined;
  const refusedHere = (field: string) =>
    unreachable.includes(field) ? t('identity.provider.urlRefused') : undefined;
  const set = <K extends keyof OAuthProviderForm>(field: K, value: OAuthProviderForm[K]) =>
    onChange({ ...form, [field]: value });
  const text = (field: keyof OAuthProviderForm) => ({
    value: form[field] as string,
    onChange: (event: { target: { value: string } }) => set(field, event.target.value),
    autoComplete: 'off',
    spellCheck: false,
    'aria-invalid': invalid(field),
  });

  const labelField = (hint?: string) => (
    <FormRow id="provider-label" label={t('identity.provider.label')} description={hint}>
      <Input id="provider-label" {...text('displayName')} spellCheck />
    </FormRow>
  );

  return (
    <>
      {shows('id') && (
        <div className="grid gap-5 sm:grid-cols-2">
          <FormRow
            id="provider-id"
            label={t('identity.provider.id')}
            description={t('identity.provider.idHint')}
          >
            <Input
              id="provider-id"
              className="font-mono"
              required
              disabled={Boolean(stored)}
              {...text('id')}
            />
          </FormRow>
          {labelField()}
        </div>
      )}

      {shows('discoveryUrl') && (
        <FormRow
          id="provider-discovery"
          label={t('identity.provider.discovery')}
          description={t('identity.provider.httpsHint')}
          error={refusedHere('discoveryUrl')}
        >
          <Input
            id="provider-discovery"
            type="url"
            className="font-mono"
            required
            {...text('discoveryUrl')}
          />
        </FormRow>
      )}

      <FormRow
        id="provider-client-id"
        label={t(type === 'apple' ? 'identity.provider.servicesId' : 'identity.provider.clientId')}
        description={type === 'apple' ? t('identity.provider.servicesIdHint') : undefined}
      >
        <Input id="provider-client-id" className="font-mono" required {...text('clientId')} />
      </FormRow>

      {shows('clientSecret') && (
        <FormRow
          id="provider-secret"
          label={t('identity.provider.clientSecret')}
          description={t('identity.provider.secretHint')}
        >
          <Input
            id="provider-secret"
            type="password"
            placeholder={t(
              stored?.clientSecretSet ? 'identity.provider.stored' : 'identity.provider.required',
            )}
            required={!stored?.clientSecretSet}
            {...text('clientSecret')}
          />
        </FormRow>
      )}

      {shows('tenantId') && (
        <FormRow
          id="provider-tenant"
          label={t('identity.provider.tenant')}
          description={t('identity.provider.tenantHint')}
        >
          <Input
            id="provider-tenant"
            className="font-mono"
            placeholder={MICROSOFT_DEFAULT_TENANT}
            {...text('tenantId')}
          />
        </FormRow>
      )}

      {shows('issuer') && (
        <FormRow
          id="provider-issuer"
          label={t('identity.provider.issuer')}
          description={t('identity.provider.issuerHint')}
          error={refusedHere('issuer')}
        >
          <Input
            id="provider-issuer"
            type="url"
            className="font-mono"
            placeholder={GITLAB_DEFAULT_ISSUER}
            {...text('issuer')}
          />
        </FormRow>
      )}

      {shows('teamId') && (
        <div className="grid gap-5 sm:grid-cols-2">
          <FormRow
            id="provider-team"
            label={t('identity.provider.teamId')}
            description={t('identity.provider.appleIdHint')}
          >
            <Input
              id="provider-team"
              className="font-mono uppercase"
              maxLength={APPLE_ID_LENGTH}
              required
              {...text('teamId')}
            />
          </FormRow>
          <FormRow
            id="provider-key"
            label={t('identity.provider.keyId')}
            description={t('identity.provider.appleIdHint')}
          >
            <Input
              id="provider-key"
              className="font-mono uppercase"
              maxLength={APPLE_ID_LENGTH}
              required
              {...text('keyId')}
            />
          </FormRow>
        </div>
      )}

      {shows('privateKey') && (
        <FormRow
          id="provider-private-key"
          label={t('identity.provider.privateKey')}
          description={t(
            stored?.privateKeySet ? 'identity.provider.keyStoredHint' : 'identity.provider.keyHint',
          )}
        >
          <Textarea
            id="provider-private-key"
            rows={5}
            className="min-h-28 font-mono text-xs"
            placeholder={t('identity.provider.keyPlaceholder')}
            required={!stored?.privateKeySet}
            {...text('privateKey')}
          />
        </FormRow>
      )}

      <div className="flex flex-col gap-2">
        <FormRow
          id="provider-redirect"
          label={t('identity.provider.redirect')}
          description={t('identity.provider.redirectHint')}
        >
          <div className="flex gap-2">
            <Input
              id="provider-redirect"
              type="url"
              className="min-w-0 flex-1 font-mono"
              required
              {...text('redirectUri')}
            />
            <CopyButton
              value={form.redirectUri.trim()}
              label={t('identity.provider.copy')}
              copiedLabel={t('identity.provider.copied')}
              variant="outline"
              disabled={!form.redirectUri.trim()}
              className="shrink-0"
            />
          </div>
        </FormRow>
        <div className="flex flex-col gap-0.5 rounded-md bg-muted px-3 py-2.5">
          <p className="text-sm font-medium">{t(`identity.provider.register.${type}.title`)}</p>
          <p className="text-xs text-foreground-secondary">
            {t(`identity.provider.register.${type}.where`)} {t('identity.provider.registerExact')}
          </p>
        </div>
      </div>

      {shows('scopes') && (
        <FormRow
          id="provider-scope"
          label={t('identity.provider.scopes')}
          description={t('identity.provider.scopesHint')}
        >
          <ScopesInput
            id="provider-scope"
            value={form.scopes}
            onChange={(scopes) => set('scopes', scopes)}
            invalid={Boolean(invalid('scopes'))}
          />
        </FormRow>
      )}

      {!shows('id') && labelField(t('identity.provider.optional'))}

      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <span id="provider-offer" className="text-sm font-medium">
            {t('identity.provider.offer')}
          </span>
          <span id="provider-offer-hint" className="text-xs text-foreground-secondary">
            {t('identity.provider.offerHint')}
          </span>
        </div>
        <Switch
          checked={form.enabled}
          onCheckedChange={(enabled) => set('enabled', enabled)}
          aria-labelledby="provider-offer"
          aria-describedby="provider-offer-hint"
        />
      </div>
    </>
  );
}
