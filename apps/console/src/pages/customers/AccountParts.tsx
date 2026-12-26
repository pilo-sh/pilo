import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { CircleAlert, CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { ACCOUNT_ACCESS_TONES, SUSPENDED_TONE } from './customers.constants';
import { isNotFound } from './customers.helpers';
import type { CustomerAccount } from './customers.types';

// The pieces the accounts list and an account's sheet share.

export function AccountAvatar({
  account,
  size,
  className,
}: {
  account: CustomerAccount;
  size?: 'md' | 'lg';
  className?: string | undefined;
}) {
  return (
    <EntityAvatar
      seed={account.id}
      label={account.firstName || account.email}
      imageUrl={account.avatarUrl}
      shape="circle"
      size={size}
      className={className}
    />
  );
}

// A suspended account says so in place of its access.
export function AccessBadge({ account }: { account: CustomerAccount }) {
  const { t } = useI18n();
  return account.suspendedAt ? (
    <StatusBadge tone={SUSPENDED_TONE}>{t('customers.accounts.suspended')}</StatusBadge>
  ) : (
    <StatusBadge tone={ACCOUNT_ACCESS_TONES[account.access]}>
      {t(`accounts.access.${account.access}`)}
    </StatusBadge>
  );
}

// A failed account action: an account that no longer exists is said as such.
export function AccountErrorAlert({ error }: { error: unknown }) {
  const { t } = useI18n();
  const blocking = error instanceof ApiError ? (error.organizations ?? []) : [];
  if (blocking.length) {
    // The refusal names what blocks the deletion: each a link to its page, to delete it there.
    return (
      <div className="flex flex-col gap-2">
        <ErrorAlert error={error} />
        <p className="text-sm text-foreground-secondary">{t('customers.accounts.blocking')}</p>
        <ul className="flex flex-col gap-1 text-sm">
          {blocking.map((one) => (
            <li key={one.id}>
              <Link
                to={routePath('customerOrganization', { organization: one.id })}
                className="font-medium text-brand-text hover:underline"
              >
                {one.name ?? t('customerOrganizations.personal')}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (!isNotFound(error)) return <ErrorAlert error={error} />;
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>{t('customers.accounts.notFound')}</AlertTitle>
    </Alert>
  );
}

export function SignedOutAlert({ account }: { account: CustomerAccount }) {
  const { t } = useI18n();
  return (
    <Alert variant="success">
      <CircleCheck aria-hidden="true" />
      <AlertTitle>{t('customers.accounts.signOut.done', { email: account.email })}</AlertTitle>
    </Alert>
  );
}

export function Verified({ verified }: { verified: boolean }) {
  const { t } = useI18n();
  return verified ? (
    <span className="inline-flex items-center gap-1.5">
      <CircleCheck className="size-4 text-success-foreground" aria-hidden="true" />
      {t('accounts.verified')}
    </span>
  ) : (
    <span className="text-foreground-secondary">{t('accounts.unverified')}</span>
  );
}

// A titled part of the sheet, a hairline under its title.
export function SheetSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="border-b border-border pb-2.5 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}
