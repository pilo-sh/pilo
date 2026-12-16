import { BrandMark } from '@/components/patterns/BrandMark';
import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@shadcnstack/react/components/collapsible';
import { Input } from '@shadcnstack/react/components/input';
import { Switch } from '@shadcnstack/react/components/switch';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import {
  CONNECT_REFUSALS,
  INVALID_FORM,
  PAYMENT_PERMISSION_ACCESS,
  WEBHOOK_PATH_PREFIX,
} from './payments.constants';
import {
  billingProviderName,
  connectProblems,
  permissionLabel,
  webhookBase,
} from './payments.helpers';
import { useBillingProvider, useConnectProvider } from './payments.queries';
import type { BillingProviderInput, ConnectForm, ConnectRefusal } from './payments.types';
import { ProviderErrorAlert } from './ProviderErrorAlert';

// Connecting a provider account with one key (ADR-016), or replacing it: the API checks the key
// with the provider, then registers the webhook endpoint under the instance's public address
// (prefilled with this console's origin). « Advanced » changes that address, or takes the signing
// secret of an endpoint made by hand. Secrets are never shown again.
export function ConnectSheet({
  provider,
  replacing,
  onClose,
}: {
  provider: string;
  replacing: boolean;
  onClose: () => void;
}) {
  const { t, te } = useI18n();
  const connect = useConnectProvider();
  const name = billingProviderName(provider);
  // The API's public address, as the active connection registered it; else the admin types it:
  // never this console's origin, which may be another host (#459).
  const base = webhookBase(useBillingProvider().data?.webhookUrl);
  const [form, setForm] = useState<ConnectForm>({
    apiSecret: '',
    publicBaseUrl: base,
    manual: false,
    webhookSecret: '',
  });
  const [advanced, setAdvanced] = useState(!base);
  const [refused, setRefused] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [refusal, setRefusal] = useState<{ kind: ConnectRefusal; missing: string[] }>();
  const [failure, setFailure] = useState<unknown>();

  // The provider's own help when the console has it, the generic one otherwise.
  const help = (field: string): string | undefined => {
    const own = `payments.providers.${provider}.${field}`;
    const generic = `payments.providers.default.${field}`;
    if (te(own)) return t(own, { provider: name });
    return te(generic) ? t(generic, { provider: name }) : undefined;
  };
  const invalid = (field: string) => refused.includes(field) || undefined;
  const set = (patch: Partial<ConnectForm>) => setForm((current) => ({ ...current, ...patch }));

  const submit = () => {
    setRefusal(undefined);
    setFailure(undefined);
    const problems = connectProblems(form);
    setRefused(problems);
    setChecked(problems.length > 0);
    if (problems.length) {
      if (problems.some((field) => field !== 'apiSecret')) setAdvanced(true);
      return;
    }
    const input: BillingProviderInput = form.manual
      ? { provider, apiSecret: form.apiSecret, webhookSecret: form.webhookSecret }
      : { provider, apiSecret: form.apiSecret, publicBaseUrl: form.publicBaseUrl.trim() };
    connect.mutate(input, {
      onSuccess: onClose,
      onError: (error) => {
        const code = error instanceof ApiError ? error.code : undefined;
        const kind =
          code && code in CONNECT_REFUSALS
            ? CONNECT_REFUSALS[code as keyof typeof CONNECT_REFUSALS]
            : undefined;
        if (kind) {
          setRefusal({
            kind,
            missing: error instanceof ApiError ? (error.permissions ?? []) : [],
          });
          setRefused([kind === 'urlRejected' ? 'publicBaseUrl' : 'apiSecret']);
          if (kind === 'urlRejected') setAdvanced(true);
          return;
        }
        setFailure(error);
        setRefused([...invalidFields(error)]);
      },
    });
  };

  return (
    <FormSheet
      icon={<BrandMark id={provider} name={name} size="md" />}
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(replacing ? 'payments.sheet.replaceTitle' : 'payments.sheet.title', {
        provider: name,
      })}
      description={t('payments.sheet.lead')}
      submitLabel={t('payments.sheet.submit')}
      pending={connect.isPending}
      onSubmit={submit}
    >
      {checked && <ErrorAlert error={INVALID_FORM} />}
      {failure ? <ProviderErrorAlert error={failure} provider={name} /> : null}

      <FormRow
        id="payment-api-secret"
        label={help('apiSecret') ?? t('payments.sheet.apiSecret')}
        description={help('apiSecretHint')}
      >
        <Input
          id="payment-api-secret"
          type="password"
          className="font-mono"
          autoComplete="off"
          autoFocus
          required
          value={form.apiSecret}
          onChange={(event) => set({ apiSecret: event.target.value })}
          placeholder={help('apiSecretHolder')}
          aria-invalid={invalid('apiSecret')}
        />
      </FormRow>

      {/* What to tick on a restricted key: the last three serve publishing and provider tax. */}
      <div className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">{t('payments.sheet.permissions')}</span>
        <ul className="flex list-disc flex-col gap-0.5 pl-5 text-foreground-secondary">
          {Object.keys(PAYMENT_PERMISSION_ACCESS).map((permission) => (
            <li key={permission}>{permissionLabel(t, te, permission)}</li>
          ))}
        </ul>
      </div>
      {replacing && (
        <p className="text-sm text-foreground-secondary">
          {t('payments.sheet.replaceTax', { provider: name })}
        </p>
      )}

      <Collapsible open={advanced} onOpenChange={setAdvanced} className="flex flex-col gap-4">
        <CollapsibleTrigger className="focus-ring group flex w-fit items-center gap-1.5 rounded-control text-sm font-medium">
          <ChevronRight
            className="size-4 transition-transform group-data-[state=open]:rotate-90"
            aria-hidden="true"
          />
          {t('payments.sheet.advanced')}
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-4 pl-5.5">
          {!form.manual && (
            <FormRow
              id="payment-base-url"
              label={t('payments.sheet.baseUrl')}
              description={t('payments.sheet.baseUrlHint', {
                provider: name,
                address: `${form.publicBaseUrl.trim().replace(/\/+$/, '') || t('payments.sheet.baseUrlPlaceholder')}${WEBHOOK_PATH_PREFIX}${provider}/…`,
              })}
            >
              <Input
                id="payment-base-url"
                type="url"
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                value={form.publicBaseUrl}
                placeholder={t('payments.sheet.baseUrlPlaceholder')}
                onChange={(event) => set({ publicBaseUrl: event.target.value })}
                aria-invalid={invalid('publicBaseUrl')}
              />
            </FormRow>
          )}
          <div className="flex items-start gap-3">
            <Switch
              id="payment-manual"
              checked={form.manual}
              onCheckedChange={(manual) => set({ manual })}
              aria-labelledby="payment-manual-label"
              aria-describedby="payment-manual-hint"
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span id="payment-manual-label" className="text-sm font-medium">
                {t('payments.sheet.manual')}
              </span>
              <span id="payment-manual-hint" className="text-sm text-foreground-secondary">
                {t('payments.sheet.manualHint', { provider: name })}
              </span>
            </div>
          </div>
          {form.manual && (
            <FormRow
              id="payment-webhook-secret"
              label={t('payments.sheet.webhookSecret')}
              description={help('webhookSecretHint')}
            >
              <Input
                id="payment-webhook-secret"
                type="password"
                className="font-mono"
                autoComplete="off"
                value={form.webhookSecret}
                onChange={(event) => set({ webhookSecret: event.target.value })}
                placeholder={help('webhookSecretHolder')}
                aria-invalid={invalid('webhookSecret')}
              />
            </FormRow>
          )}
        </CollapsibleContent>
      </Collapsible>

      {refusal && (
        <Alert variant="destructive">
          <AlertTitle>{t(`payments.sheet.${refusal.kind}`, { provider: name })}</AlertTitle>
          <AlertDescription>
            <p>{t(`payments.sheet.${refusal.kind}Lead`, { provider: name })}</p>
            {refusal.kind === 'insufficient' && refusal.missing.length > 0 && (
              <ul className="list-disc pl-4">
                {refusal.missing.map((permission) => (
                  <li key={permission}>{permissionLabel(t, te, permission)}</li>
                ))}
              </ul>
            )}
          </AlertDescription>
        </Alert>
      )}
    </FormSheet>
  );
}
