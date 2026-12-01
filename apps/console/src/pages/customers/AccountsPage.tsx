import { Avatar, AvatarFallback, AvatarImage } from '@shadcnstack/react/components/avatar';
import { Button } from '@shadcnstack/react/components/button';
import { Card, CardContent, CardFooter, CardHeader } from '@shadcnstack/react/components/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@shadcnstack/react/components/empty';
import { Input } from '@shadcnstack/react/components/input';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FactList } from '@/components/patterns/FormRow';
import { Page } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { ACCOUNT_ACCESS_TONES } from './customers.constants';
import { languageName } from './customers.helpers';
import { useAccount, useChangeAccess } from './customers.queries';
import type { CustomerAccount } from './customers.types';

// The application's users, found by their exact email: who it is, and its access. Owners and
// admins give access to an account on the waitlist. The email stays in the page, never in the URL.
export function AccountsPage() {
  const { t } = useI18n();
  const [typed, setTyped] = useState('');
  const [email, setEmail] = useState('');
  const [missing, setMissing] = useState(false);
  const query = useAccount(email);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = typed.trim();
    setMissing(!value);
    if (value) setEmail(value);
  };
  const invalid = missing || (query.error instanceof ApiError && query.error.status === 400);

  return (
    <Page title={t('accounts.title')} description={t('accounts.lead')}>
      <Card className="max-w-3xl">
        <CardContent>
          <form onSubmit={submit} noValidate role="search" className="flex flex-col gap-2">
            <label htmlFor="account-email" className="text-sm font-medium">
              {t('accounts.email')}
            </label>
            <div className="flex gap-2">
              <Input
                id="account-email"
                type="email"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder={t('customers.accounts.placeholder')}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1"
                aria-describedby="account-email-hint"
                aria-invalid={invalid || undefined}
              />
              <Button type="submit" disabled={query.isFetching}>
                {t('accounts.find')}
              </Button>
            </div>
            {invalid ? (
              <p id="account-email-hint" className="text-sm text-destructive" role="alert">
                {t(missing ? 'accounts.emailRequired' : 'accounts.emailInvalid')}
              </p>
            ) : (
              <p id="account-email-hint" className="text-xs text-muted-foreground">
                {t('accounts.hint')}
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      {!email || missing ? (
        <Empty className="max-w-3xl rounded-card border border-dashed border-border py-12">
          <EmptyHeader>
            <EmptyTitle>{t('customers.accounts.promptTitle')}</EmptyTitle>
            <EmptyDescription>{t('customers.accounts.prompt')}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : query.isPending ? (
        <Skeleton className="h-48 w-full max-w-3xl" />
      ) : query.isError ? (
        invalid ? null : (
          <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
        )
      ) : query.data === null ? (
        <Empty className="max-w-3xl rounded-card border border-dashed border-border py-12">
          <EmptyHeader>
            <EmptyTitle role="status">{t('accounts.none', { email })}</EmptyTitle>
            <EmptyDescription>{t('customers.accounts.noneHint')}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <AccountCard account={query.data} email={email} />
      )}
    </Page>
  );
}

function AccountCard({ account, email }: { account: CustomerAccount; email: string }) {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const change = useChangeAccess(email);
  const shown = account.firstName || account.email;
  return (
    <Card aria-label={shown} className="max-w-3xl">
      <CardHeader className="flex flex-row items-start gap-3">
        <Avatar className="size-10">
          {account.avatarUrl && <AvatarImage src={account.avatarUrl} alt="" />}
          <AvatarFallback className="text-sm font-semibold">
            {shown.charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-semibold">{shown}</span>
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="truncate">{account.email}</span>
            <StatusBadge tone={account.emailVerified ? 'success' : 'neutral'}>
              {t(account.emailVerified ? 'accounts.verified' : 'accounts.unverified')}
            </StatusBadge>
          </span>
        </div>
        <StatusBadge tone={ACCOUNT_ACCESS_TONES[account.access]}>
          {t(`accounts.access.${account.access}`)}
        </StatusBadge>
      </CardHeader>
      <CardContent>
        <FactList
          items={[
            {
              label: t('accounts.id'),
              value: <span className="font-mono text-xs">{account.id}</span>,
            },
            { label: t('accounts.language'), value: languageName(locale, account.locale) },
            { label: t('accounts.created'), value: formatDate(locale, account.createdAt) },
          ]}
        />
      </CardContent>
      <CardFooter className="flex flex-wrap items-center gap-3 border-t border-border">
        <div className="flex min-w-60 flex-1 flex-col gap-1">
          <h2 className="text-sm font-semibold">{t('accounts.accessTitle')}</h2>
          <p className="text-sm text-muted-foreground">
            {t(`accounts.accessLead.${account.access}`)}
          </p>
          {change.error ? <ErrorAlert error={change.error} /> : null}
        </div>
        {canWrite && account.access === 'WAITLIST' && (
          <Button
            type="button"
            disabled={change.isPending}
            onClick={() => change.mutate({ id: account.id, access: 'GRANTED' })}
          >
            {change.isPending ? t('patterns.saving') : t('accounts.giveAccess')}
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
