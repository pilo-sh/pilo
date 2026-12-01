import { cn } from '@shadcnstack/react/lib/utils';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Section } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { BUILT_IN_PROVIDERS, PROVIDER_NAMES } from './identity.constants';
import type { OAuthProvider, SignInMethodRow } from './identity.types';

function MethodBody({
  initial,
  name,
  detail,
  mono,
  status,
  linked,
}: {
  initial: string;
  name: string;
  detail: string;
  mono?: boolean;
  status: ReactNode;
  linked?: boolean;
}) {
  return (
    <>
      <span
        className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-xs font-semibold"
        aria-hidden="true"
      >
        {initial}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{name}</span>
        <span className={cn('truncate text-xs text-muted-foreground', mono && 'font-mono')}>
          {detail}
        </span>
      </span>
      {status}
      {linked && (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
    </>
  );
}

// The ways people sign in: email and password, always on, then each built-in service, set up
// (offered or not) or not yet. For owners and admins, a service opens its sheet: the list is the
// way to add one, with « Set up » on each service the instance does not have.
export function SignInMethods({
  providers,
  editable,
}: {
  providers: readonly OAuthProvider[];
  editable: boolean;
}) {
  const { t } = useI18n();
  const add = routePath('signInProviderNew');
  const rows: SignInMethodRow[] = BUILT_IN_PROVIDERS.map((type) => ({
    type,
    name: PROVIDER_NAMES[type],
    provider: providers.find((one) => one.provider === type),
  }));

  return (
    <Section
      title={t('identity.methods.title')}
      description={t(editable ? 'identity.methods.leadEditable' : 'identity.methods.lead')}
    >
      <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
        <li className="flex items-center gap-3 px-4 py-3">
          <MethodBody
            initial="E"
            name={t('identity.methods.password.name')}
            detail={t('identity.methods.password.lead')}
            status={<StatusBadge tone="neutral">{t('identity.methods.alwaysOn')}</StatusBadge>}
          />
        </li>
        {rows.map((row) => {
          const body = (
            <MethodBody
              initial={row.name.charAt(0)}
              name={row.name}
              detail={row.provider ? row.provider.clientId : t('identity.methods.notSetUp')}
              mono={Boolean(row.provider)}
              linked={editable}
              status={
                row.provider ? (
                  <StatusBadge tone={row.provider.enabled ? 'success' : 'neutral'}>
                    {t(
                      row.provider.enabled
                        ? 'identity.methods.enabled'
                        : 'identity.methods.disabled',
                    )}
                  </StatusBadge>
                ) : (
                  editable && (
                    <span className="text-xs text-muted-foreground">
                      {t('identity.methods.setUp')}
                    </span>
                  )
                )
              }
            />
          );
          return (
            <li key={row.type}>
              {editable ? (
                <Link
                  to={
                    row.provider
                      ? routePath('signInProvider', { provider: row.type })
                      : `${add}?type=${row.type}`
                  }
                  className="focus-ring flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/60"
                >
                  {body}
                </Link>
              ) : (
                <div className="flex items-center gap-3 px-4 py-3">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
