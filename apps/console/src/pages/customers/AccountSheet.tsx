import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@shadcnstack/react/components/sheet';
import { Ban, Building2, ImageOff, LogOut, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { DetailsList } from '@/components/patterns/DetailsList';
import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import type { DetailItem } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDate, formatDateTime } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { AccountAvatar, AccountErrorAlert, SheetSection, SignedOutAlert } from './AccountParts';
import { SectionEmpty } from './SectionEmpty';
import { SignInMethods } from './SignInMethods';
import { ACCOUNT_ACCESS_TONES } from './customers.constants';
import { agoLabel, languageName } from './customers.helpers';
import { useAccountOrganizations } from './customers.queries';
import type { CustomerAccount } from './customers.types';

// One account, from the right: who it is, its access, its organizations, its details, and the
// actions on it.
export function AccountSheet({
  account,
  onClose,
  pending,
  error,
  signedOut,
  onGrant,
  onDemote,
  onSignOut,
  onSuspend,
  onReinstate,
  onDelete,
  onRemoveAvatar,
}: {
  account: CustomerAccount | undefined;
  onClose: () => void;
  pending: boolean;
  error: unknown;
  signedOut: boolean;
  onGrant: (account: CustomerAccount) => void;
  onDemote: (account: CustomerAccount) => void;
  onSignOut: (account: CustomerAccount) => void;
  onSuspend: (account: CustomerAccount) => void;
  onReinstate: (account: CustomerAccount) => void;
  onDelete: (account: CustomerAccount) => void;
  onRemoveAvatar: (account: CustomerAccount) => void;
}) {
  const { t, locale } = useI18n();
  const canWrite = useCan('write');
  const items: DetailItem[] = account
    ? [
        {
          id: 'id',
          label: t('accounts.id'),
          value: <span className="font-mono text-xs break-all">{account.id}</span>,
          copy: account.id,
        },
        {
          id: 'email',
          label: t('customers.accounts.details.email'),
          value: account.email,
          copy: account.email,
        },
        {
          id: 'verified',
          label: t('customers.accounts.details.verifiedAt'),
          value: account.emailVerified
            ? account.emailVerifiedAt
              ? formatDateTime(locale, account.emailVerifiedAt)
              : t('accounts.verified')
            : t('customers.accounts.details.unverified'),
        },
        {
          id: 'lastSignIn',
          label: t('customers.accounts.details.lastSignIn'),
          value: account.lastSignedInAt
            ? formatDateTime(locale, account.lastSignedInAt)
            : t('customers.accounts.never'),
        },
        {
          id: 'methods',
          label: t('customers.accounts.details.methods'),
          value: <SignInMethods methods={account.signInMethods} labelled />,
        },
        {
          id: 'language',
          label: t('accounts.language'),
          value: languageName(locale, account.locale),
        },
        {
          id: 'created',
          label: t('accounts.created'),
          value: formatDateTime(locale, account.createdAt),
        },
      ]
    : [];
  return (
    <Sheet
      open={account !== undefined}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent closeLabel={t('patterns.close')} className="w-full sm:max-w-md">
        {account && (
          <>
            <SheetHeader className="flex-row items-center gap-3.5 border-b border-border pr-12 pb-5">
              <AccountAvatar account={account} size="lg" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <SheetTitle className="truncate text-lg leading-6">
                  {account.firstName || account.email}
                </SheetTitle>
                <SheetDescription className="truncate text-sm text-foreground-secondary">
                  {account.firstName ? `${account.email} · ` : ''}
                  {account.lastSignedInAt
                    ? t('customers.accounts.lastActive', {
                        ago: agoLabel(locale, account.lastSignedInAt),
                      })
                    : t('customers.accounts.neverActive')}
                </SheetDescription>
              </div>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-4 pt-1 pb-6">
              {account.suspendedAt && (
                <Alert variant="destructive">
                  <Ban aria-hidden="true" />
                  <AlertTitle>
                    {t('customers.accounts.suspendedOn', {
                      date: formatDate(locale, account.suspendedAt),
                    })}
                  </AlertTitle>
                  <AlertDescription>{t('customers.accounts.suspendedLead')}</AlertDescription>
                </Alert>
              )}
              <SheetSection title={t('accounts.accessTitle')}>
                <div className="flex items-start justify-between gap-4">
                  <p className="text-sm text-foreground-secondary">
                    {t(`accounts.accessLead.${account.access}`)}
                  </p>
                  <StatusBadge tone={ACCOUNT_ACCESS_TONES[account.access]}>
                    {t(`accounts.access.${account.access}`)}
                  </StatusBadge>
                </div>
                {error ? <AccountErrorAlert error={error} /> : null}
                {signedOut ? <SignedOutAlert account={account} /> : null}
              </SheetSection>
              <AccountOrganizations account={account} />
              <DetailsList title={t('customers.accounts.details.title')} items={items} />
              {canWrite && (
                <SheetSection title={t('customers.accounts.sessions.title')}>
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-sm text-foreground-secondary">
                      {t('customers.accounts.sessions.lead')}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      disabled={pending}
                      onClick={() => onSignOut(account)}
                    >
                      <LogOut aria-hidden="true" />
                      {t('customers.accounts.signOut.action')}
                    </Button>
                  </div>
                </SheetSection>
              )}
              {canWrite && account.avatarUrl && (
                <SheetSection title={t('customers.accounts.removeAvatar.sectionTitle')}>
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-sm text-foreground-secondary">
                      {t('customers.accounts.removeAvatar.sectionLead')}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      disabled={pending}
                      onClick={() => onRemoveAvatar(account)}
                    >
                      <ImageOff aria-hidden="true" />
                      {t('customers.accounts.removeAvatar.action')}
                    </Button>
                  </div>
                </SheetSection>
              )}
              {canWrite && (
                <SheetSection title={t('customers.accounts.delete.sectionTitle')}>
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-sm text-foreground-secondary">
                      {t('customers.accounts.delete.sectionLead')}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0 text-destructive hover:text-destructive"
                      disabled={pending}
                      onClick={() => onDelete(account)}
                    >
                      <Trash2 aria-hidden="true" />
                      {t('customers.accounts.delete.action')}
                    </Button>
                  </div>
                </SheetSection>
              )}
            </div>
            {canWrite && (
              <SheetFooter className="flex-row justify-end gap-2 border-t border-border">
                <Button variant="outline" onClick={onClose}>
                  {t('patterns.close')}
                </Button>
                {account.suspendedAt ? (
                  <Button variant="outline" disabled={pending} onClick={() => onReinstate(account)}>
                    {t('customers.accounts.reinstate')}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    className="text-destructive hover:text-destructive"
                    disabled={pending}
                    onClick={() => onSuspend(account)}
                  >
                    {t('customers.accounts.suspend.action')}
                  </Button>
                )}
                {account.access === 'WAITLIST' ? (
                  <Button disabled={pending} onClick={() => onGrant(account)}>
                    {t('accounts.giveAccess')}
                  </Button>
                ) : (
                  <Button variant="outline" disabled={pending} onClick={() => onDemote(account)}>
                    {t('customers.accounts.backToWaitlist')}
                  </Button>
                )}
              </SheetFooter>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

// The organizations the account belongs to, read when the sheet opens: each one's tile linked to
// its page, its kind, the account's role there and since when.
function AccountOrganizations({ account }: { account: CustomerAccount }) {
  const { t, locale } = useI18n();
  const query = useAccountOrganizations(account.id);
  return (
    <SheetSection title={t('customers.accounts.organizations.title')}>
      {query.isError ? (
        <AccountErrorAlert error={query.error} />
      ) : query.isPending ? (
        <p className="text-sm text-foreground-secondary">{t('patterns.loading')}</p>
      ) : query.data.length === 0 ? (
        <SectionEmpty icon={Building2} title={t('customers.accounts.organizations.none')} />
      ) : (
        <ul className="flex flex-col">
          {query.data.map((membership) => {
            const { organization } = membership;
            // A personal organization has no name: it is titled by its owner, this account.
            const title = organization.name ?? account.email;
            return (
              <li
                key={organization.id}
                className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0"
              >
                <EntityAvatar
                  seed={organization.id}
                  label={title}
                  imageUrl={organization.logoUrl}
                  shape="square"
                  size="sm"
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link
                    to={routePath('customerOrganization', { organization: organization.id })}
                    className="truncate text-sm font-medium hover:underline"
                  >
                    {title}
                  </Link>
                  <span className="truncate text-sm text-foreground-secondary">
                    {t(`customers.organizations.kind.${organization.kind}`)} ·{' '}
                    {membership.role.name}
                  </span>
                </div>
                <span
                  className="shrink-0 text-sm text-foreground-secondary"
                  title={formatDateTime(locale, membership.joinedAt)}
                >
                  {t('customers.accounts.organizations.joined', {
                    date: formatDate(locale, membership.joinedAt),
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </SheetSection>
  );
}
