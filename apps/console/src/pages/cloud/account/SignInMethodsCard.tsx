import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { CircleAlert, CircleCheck, Info, KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { BRAND_ICONS, INK_BRANDS } from '@/components/patterns/patterns.constants';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { failureReason } from '@/platform/platform';
import type { PlatformAccount, PlatformOAuthProvider } from '@/platform/platform.types';
import { useApplication } from '@/session/session';
import { ROUTES } from '@/app/routes.constants';
import { OAUTH_PROVIDER_NAMES } from '../cloud.constants';
import { useOAuthProviders, useRequestPasswordReset } from '../cloud.queries';
import { linkReturnFrom, returnToOf } from '../cloud.rules';
import type { LinkReturn } from '../cloud.types';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { ProviderFailureAlert } from '../ProviderFailureAlert';
import { AccountCard } from './AccountCard';
import { useLinkIdentity, useSignInMethods, useUnlinkIdentity } from './account.queries';

// The ways the developer signs in (Polar's « Authentication methods », #430): each provider, linked
// with its address and « Unlink », or « Link »; a provider turned off but linked can still be
// unlinked. Then the password, set or to set by an emailed link. Linking and unlinking ask for the
// password when the account has one. A link returns here with `?linked=` or `?link_error=`, read
// once and taken out of the address; the list, read again, says whether it worked.
export function SignInMethodsCard({ account }: { account: PlatformAccount }) {
  const { t, locale } = useI18n();
  const application = useApplication();
  const methods = useSignInMethods();
  const offered = useOAuthProviders().data ?? [];
  const link = useLinkIdentity();
  const unlink = useUnlinkIdentity();
  const setPassword = useRequestPasswordReset();
  const [returned] = useState<LinkReturn>(() => linkReturnFrom(window.location.search));
  const [asking, setAsking] = useState<{ provider: PlatformOAuthProvider; unlink: boolean } | null>(
    null,
  );
  const [password, setPasswordValue] = useState('');
  const [unlinked, setUnlinked] = useState<PlatformOAuthProvider | null>(null);
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if (!search) return;
    const params = new URLSearchParams(search);
    params.delete('linked');
    params.delete('link_error');
    const rest = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${pathname}${rest ? `?${rest}` : ''}${hash}`,
    );
  }, []);

  if (methods.isPending) {
    return (
      <AccountCard title={t('cloud.methods.title')} lead={t('cloud.methods.lead')}>
        <Skeleton className="h-24 w-full" />
      </AccountCard>
    );
  }
  if (methods.isError) {
    return (
      <AccountCard title={t('cloud.methods.title')} lead={t('cloud.methods.lead')}>
        <PlatformFailureAlert error={methods.error} />
      </AccountCard>
    );
  }

  const { identities, hasPassword } = methods.data;
  const linkedProviders = identities.map((one) => one.provider);
  // The providers to show: those turned on, and any still linked though turned off since.
  const providers = [...offered, ...linkedProviders.filter((one) => !offered.includes(one))];
  const confirmedLink =
    returned.linked && linkedProviders.includes(returned.linked) ? returned.linked : undefined;
  const returnTo = returnToOf(`/${application.slug}${ROUTES.accountSecurity}`);
  const pending = asking?.unlink ? unlink : link;

  const close = () => {
    setAsking(null);
    setPasswordValue('');
  };
  const go = (provider: PlatformOAuthProvider, asUnlink: boolean, typed?: string) => {
    const body = typed ? { password: typed } : {};
    if (asUnlink) {
      unlink.mutate(
        { provider, ...body },
        {
          onSuccess: () => {
            setUnlinked(provider);
            close();
          },
        },
      );
    } else if (returnTo) {
      link.mutate({ provider, returnTo, ...body });
    }
  };
  const start = (provider: PlatformOAuthProvider, asUnlink: boolean) => {
    link.reset();
    unlink.reset();
    setUnlinked(null);
    // With a password, or to unlink (which cannot be undone from here), a dialog first.
    if (hasPassword || asUnlink) setAsking({ provider, unlink: asUnlink });
    else go(provider, false);
  };

  return (
    <AccountCard title={t('cloud.methods.title')} lead={t('cloud.methods.lead')}>
      {returned.error && <LinkFailure code={returned.error} />}
      {confirmedLink && (
        <Alert>
          <CircleCheck aria-hidden="true" />
          <AlertTitle className="line-clamp-none">
            {t('cloud.methods.linked', { provider: OAUTH_PROVIDER_NAMES[confirmedLink] })}
          </AlertTitle>
        </Alert>
      )}
      {unlinked && (
        <p role="status" className="text-sm text-foreground-secondary">
          {t('cloud.methods.unlinked', { provider: OAUTH_PROVIDER_NAMES[unlinked] })}
        </p>
      )}
      {!asking && <ProviderFailureAlert error={link.error ?? unlink.error} />}
      <ul className="flex flex-col divide-y divide-border rounded-card border border-border">
        {providers.map((provider) => {
          const identity = identities.find((one) => one.provider === provider);
          const name = OAUTH_PROVIDER_NAMES[provider];
          return (
            <MethodRow
              key={provider}
              icon={<ProviderIcon provider={provider} />}
              name={name}
              detail={
                identity
                  ? (identity.email ??
                    t('cloud.methods.linkedOn', { date: formatDate(locale, identity.linkedAt) }))
                  : t('cloud.methods.notLinked')
              }
            >
              {identity ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={t('cloud.methods.unlinkNamed', { provider: name })}
                  disabled={unlink.isPending}
                  onClick={() => start(provider, true)}
                >
                  {t('cloud.methods.unlink')}
                </Button>
              ) : (
                offered.includes(provider) && (
                  <Button
                    type="button"
                    size="sm"
                    aria-label={t('cloud.methods.linkNamed', { provider: name })}
                    disabled={link.isPending || !returnTo}
                    onClick={() => start(provider, false)}
                  >
                    {t('cloud.methods.link')}
                  </Button>
                )
              )}
            </MethodRow>
          );
        })}
        <MethodRow
          icon={<KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />}
          name={t('cloud.methods.password')}
          detail={
            hasPassword
              ? t('cloud.methods.passwordSet')
              : setPassword.isSuccess
                ? t('cloud.account.password.linkSent', { email: account.email })
                : t('cloud.methods.passwordUnset')
          }
        >
          {!hasPassword && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={setPassword.isPending || setPassword.isSuccess}
              onClick={() => setPassword.mutate(account.email)}
            >
              {t('cloud.account.password.sendLink')}
            </Button>
          )}
        </MethodRow>
      </ul>
      <PlatformFailureAlert error={setPassword.error} />
      {asking && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && close()}
          destructive={asking.unlink}
          title={t(asking.unlink ? 'cloud.methods.unlinkTitle' : 'cloud.methods.linkTitle', {
            provider: OAUTH_PROVIDER_NAMES[asking.provider],
          })}
          description={t(asking.unlink ? 'cloud.methods.unlinkLead' : 'cloud.methods.linkLead')}
          confirmLabel={t(asking.unlink ? 'cloud.methods.unlink' : 'cloud.methods.continue')}
          pending={pending.isPending}
          confirmDisabled={hasPassword && !password}
          onConfirm={() => go(asking.provider, asking.unlink, hasPassword ? password : undefined)}
        >
          <div className="flex flex-col gap-4">
            <ProviderFailureAlert error={pending.error} />
            {hasPassword && (
              <FormRow id="method-password" label={t('form.password')}>
                <PasswordInput
                  id="method-password"
                  autoComplete="current-password"
                  invalid={
                    pending.error
                      ? ['invalid_password', 'password_required'].includes(
                          failureReason(pending.error),
                        )
                      : false
                  }
                  showLabel={t('form.show')}
                  hideLabel={t('form.hide')}
                  value={password}
                  onChange={(event) => setPasswordValue(event.target.value)}
                />
              </FormRow>
            )}
          </div>
        </ConfirmDialog>
      )}
    </AccountCard>
  );
}

function MethodRow({
  icon,
  name,
  detail,
  children,
}: {
  icon: ReactNode;
  name: string;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 px-3.5 py-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-card">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-medium">{name}</span>
        <span className="truncate text-xs text-foreground-secondary">{detail}</span>
      </span>
      {children}
    </li>
  );
}

function ProviderIcon({ provider }: { provider: PlatformOAuthProvider }) {
  const icon = BRAND_ICONS[provider];
  const ink = INK_BRANDS.has(provider);
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={ink ? 'size-4 fill-foreground' : 'size-4'}
      style={ink ? undefined : { fill: `#${icon?.hex}` }}
    >
      <path d={icon?.path} />
    </svg>
  );
}

// Why a link did not go through. Cancelling is the developer's own choice: said plainly.
function LinkFailure({ code }: { code: NonNullable<LinkReturn['error']> }) {
  const { t } = useI18n();
  const cancelled = code === 'cancelled';
  const Icon = cancelled ? Info : CircleAlert;
  return (
    <Alert variant={cancelled ? 'default' : 'destructive'} role={cancelled ? 'status' : 'alert'}>
      <Icon aria-hidden="true" />
      <AlertTitle className="line-clamp-none">{t(`cloud.methods.errors.${code}.title`)}</AlertTitle>
      <AlertDescription>{t(`cloud.methods.errors.${code}.hint`)}</AlertDescription>
    </Alert>
  );
}
