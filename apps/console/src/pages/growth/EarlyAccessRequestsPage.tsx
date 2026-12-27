import { Alert, AlertDescription } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@shadcnstack/react/components/sheet';
import { Ban, CircleCheck, Send, Settings, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { DetailsList } from '@/components/patterns/DetailsList';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { LoadMore } from '@/components/patterns/ListToolbar';
import { Page } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn, DetailItem } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { SignUpModeLink } from '@/pages/settings/identity/SignUpModeLink';
import { EARLY_ACCESS_STATUSES, EARLY_ACCESS_TONES } from './growth.constants';
import {
  useEarlyAccessProfiles,
  useEarlyAccessRequests,
  useDeclineEarlyAccessRequest,
  useDeleteEarlyAccessRequest,
  useInviteEarlyAccessRequest,
} from './growth.queries';
import type { EarlyAccessFilter, EarlyAccessRequest, EarlyAccessStatus } from './growth.types';

// The early-access waitlist, newest first, filtered by status and profile: each address with its
// profile, how many joined with its referral code, its status and when it joined. A row opens the
// whole request: what the person wants to build, what stops them, and their referral details.
// The form's profiles and referral link are in its settings.
export function EarlyAccessRequestsPage() {
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<EarlyAccessFilter>({ status: '', profile: '' });
  // The request open, by id: read from the list, so an invitation's new status shows at once.
  const [openId, setOpenId] = useState<string>();
  const profiles = useEarlyAccessProfiles();
  const query = useEarlyAccessRequests(filter);
  const rows = query.data?.pages.flatMap((page) => page.items);
  const open = rows?.find((one) => one.id === openId);
  const filtered = filter.status !== '' || filter.profile !== '';

  const columns: DataColumn<EarlyAccessRequest>[] = [
    {
      id: 'email',
      header: t('earlyAccess.requests.columns.email'),
      cell: (one) => (
        <button
          type="button"
          onClick={() => setOpenId(one.id)}
          className="flex min-w-0 flex-col items-start gap-0.5 text-left"
        >
          <span className="max-w-72 truncate font-medium">{one.email}</span>
          {one.referredByCode && (
            <span className="text-xs text-foreground-secondary">
              {t('earlyAccess.requests.referredBy', { code: one.referredByCode })}
            </span>
          )}
        </button>
      ),
    },
    {
      id: 'profile',
      header: t('earlyAccess.requests.columns.profile'),
      className: 'hidden w-40 sm:table-cell',
      cell: (one) =>
        one.profile ? (
          <span className="font-mono text-xs">{one.profile}</span>
        ) : (
          <span className="text-foreground-secondary">{t('earlyAccess.requests.noProfile')}</span>
        ),
    },
    {
      id: 'referrals',
      header: t('earlyAccess.requests.columns.referrals'),
      numeric: true,
      className: 'w-28',
      cell: (one) => formatNumber(locale, one.referrals),
    },
    {
      id: 'status',
      header: t('earlyAccess.requests.columns.status'),
      className: 'w-28',
      cell: (one) => <RequestStatus status={one.status} />,
    },
    {
      id: 'requested',
      header: t('earlyAccess.requests.columns.requested'),
      className: 'hidden w-44 whitespace-nowrap md:table-cell',
      cell: (one) => (
        <span className="text-foreground-secondary tabular-nums">
          {formatDateTime(locale, one.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <Page
      title={t('earlyAccess.requests.title')}
      description={t('earlyAccess.requests.lead')}
      actions={
        <div className="flex items-center gap-3">
          <SignUpModeLink />
          <Button variant="outline" asChild>
            <Link to={routePath('earlyAccessSettings')}>
              <Settings aria-hidden="true" />
              {t('earlyAccess.requests.settings')}
            </Link>
          </Button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect
          aria-label={t('earlyAccess.requests.statusFilter')}
          value={filter.status}
          onChange={(event) =>
            setFilter((current) => ({
              ...current,
              status: event.target.value as EarlyAccessStatus | '',
            }))
          }
          size="sm"
        >
          <NativeSelectOption value="">{t('earlyAccess.requests.allStatuses')}</NativeSelectOption>
          {EARLY_ACCESS_STATUSES.map((one) => (
            <NativeSelectOption key={one} value={one}>
              {t(`earlyAccess.requests.status.${one}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={t('earlyAccess.requests.profileFilter')}
          value={filter.profile}
          onChange={(event) =>
            setFilter((current) => ({ ...current, profile: event.target.value }))
          }
          size="sm"
        >
          <NativeSelectOption value="">{t('earlyAccess.requests.allProfiles')}</NativeSelectOption>
          {(profiles.list.data ?? []).map((one) => (
            <NativeSelectOption key={one.code} value={one.code}>
              {one.code}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {query.isError ? (
        <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(one) => one.id}
          onRowClick={(one) => setOpenId(one.id)}
          loading={query.isPending}
          empty={{
            icon: Sparkles,
            title: t(
              filtered
                ? 'earlyAccess.requests.empty.filteredTitle'
                : 'earlyAccess.requests.empty.title',
            ),
            description: t(
              filtered
                ? 'earlyAccess.requests.empty.filteredLead'
                : 'earlyAccess.requests.empty.lead',
            ),
          }}
        />
      )}
      <LoadMore
        hasMore={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onLoad={() => void query.fetchNextPage()}
      />
      <RequestSheet
        key={openId}
        request={open}
        open={openId !== undefined}
        onClose={() => setOpenId(undefined)}
      />
    </Page>
  );
}

function RequestStatus({ status }: { status: EarlyAccessStatus }) {
  const { t } = useI18n();
  return (
    <StatusBadge tone={EARLY_ACCESS_TONES[status]}>
      {t(`earlyAccess.requests.status.${status}`)}
    </StatusBadge>
  );
}

// One request whole: what the person wrote, then their profile, language and referral details.
// Owners and admins invite it, decline a pending one (nothing is sent; it may be invited later),
// or delete it with its personal data, once asked.
function RequestSheet({
  request,
  open,
  onClose,
}: {
  request: EarlyAccessRequest | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const invite = useInviteEarlyAccessRequest();
  const decline = useDeclineEarlyAccessRequest();
  const removal = useDeleteEarlyAccessRequest();
  const [erasing, setErasing] = useState(false);
  const noSignUp =
    invite.error instanceof ApiError && invite.error.code === 'EARLY_ACCESS_SIGN_UP_URL_MISSING';
  const details: DetailItem[] = request
    ? [
        {
          id: 'email',
          label: t('earlyAccess.requests.sheet.email'),
          value: request.email,
          copy: request.email,
        },
        {
          id: 'profile',
          label: t('earlyAccess.requests.sheet.profile'),
          value: request.profile ? (
            <span className="font-mono text-xs">{request.profile}</span>
          ) : (
            t('earlyAccess.requests.noProfile')
          ),
        },
        { id: 'locale', label: t('earlyAccess.requests.sheet.locale'), value: request.locale },
        {
          id: 'referralCode',
          label: t('earlyAccess.requests.sheet.referralCode'),
          value: <span className="font-mono text-xs">{request.referralCode}</span>,
          copy: request.referralCode,
        },
        {
          id: 'referrals',
          label: t('earlyAccess.requests.sheet.referrals'),
          value: formatNumber(locale, request.referrals),
        },
        ...(request.referredByCode
          ? [
              {
                id: 'referredBy',
                label: t('earlyAccess.requests.sheet.referredBy'),
                value: <span className="font-mono text-xs">{request.referredByCode}</span>,
              },
            ]
          : []),
        ...(request.declinedAt
          ? [
              {
                id: 'declinedAt',
                label: t('earlyAccess.requests.sheet.declinedAt'),
                value: formatDateTime(locale, request.declinedAt),
              },
            ]
          : []),
        ...(request.invitedAt
          ? [
              {
                id: 'invitedAt',
                label: t('earlyAccess.requests.sheet.invitedAt'),
                value: formatDateTime(locale, request.invitedAt),
              },
            ]
          : []),
        {
          id: 'id',
          label: t('earlyAccess.requests.sheet.id'),
          value: <span className="font-mono text-xs">{request.id}</span>,
          copy: request.id,
        },
      ]
    : [];
  return (
    <Sheet open={open && request !== undefined} onOpenChange={(value) => !value && onClose()}>
      <SheetContent closeLabel={t('patterns.close')} className="w-full sm:max-w-lg">
        {request && (
          <>
            <SheetHeader className="border-b border-border pr-12 pb-5">
              <div className="flex items-center gap-2">
                <SheetTitle className="truncate">{request.email}</SheetTitle>
                <RequestStatus status={request.status} />
              </div>
              <SheetDescription>
                {t('earlyAccess.requests.sheet.requested', {
                  date: formatDateTime(locale, request.createdAt),
                })}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-6 overflow-y-auto px-4 pb-6">
              {(['idea', 'blocker'] as const).map((field) => (
                <section key={field} className="flex flex-col gap-1.5">
                  <h3 className="text-sm font-medium">
                    {t(`earlyAccess.requests.sheet.${field}`)}
                  </h3>
                  <p
                    className={
                      request[field]
                        ? 'text-sm leading-6 whitespace-pre-wrap text-pretty'
                        : 'text-sm text-foreground-secondary'
                    }
                  >
                    {request[field] ?? t('earlyAccess.requests.sheet.none')}
                  </p>
                </section>
              ))}
              <DetailsList title={t('earlyAccess.requests.sheet.details')} items={details} />
            </div>
            {can && (
              <SheetFooter className="border-t border-border">
                {invite.isSuccess && (
                  <Alert>
                    <CircleCheck className="text-success-foreground" aria-hidden="true" />
                    <AlertDescription>{t('earlyAccess.requests.sheet.invited')}</AlertDescription>
                  </Alert>
                )}
                {noSignUp ? (
                  <Alert variant="destructive">
                    <AlertDescription className="flex flex-col items-start gap-2">
                      {t('errors.earlyAccessSignUpMissing')}
                      <Link
                        to={routePath('earlyAccessSettings')}
                        className="font-medium text-foreground underline underline-offset-4"
                      >
                        {t('earlyAccess.requests.sheet.setSignUp')}
                      </Link>
                    </AlertDescription>
                  </Alert>
                ) : (
                  invite.error && <ErrorAlert error={invite.error} />
                )}
                {decline.error ? <ErrorAlert error={decline.error} /> : null}
                <p className="text-sm text-pretty text-foreground-secondary">
                  {t(
                    request.status === 'invited'
                      ? 'earlyAccess.requests.sheet.resendLead'
                      : 'earlyAccess.requests.sheet.inviteLead',
                  )}
                </p>
                <Button
                  variant={request.status === 'invited' ? 'outline' : 'default'}
                  disabled={invite.isPending}
                  onClick={() => {
                    invite.reset();
                    invite.mutate(request.id);
                  }}
                >
                  <Send aria-hidden="true" />
                  {t(
                    request.status === 'invited'
                      ? 'earlyAccess.requests.sheet.resend'
                      : 'earlyAccess.requests.sheet.invite',
                  )}
                </Button>
                <div className="flex flex-wrap gap-2">
                  {request.status === 'pending' && (
                    <Button
                      variant="outline"
                      disabled={decline.isPending}
                      onClick={() => {
                        decline.reset();
                        decline.mutate(request.id);
                      }}
                    >
                      <Ban aria-hidden="true" />
                      {t('earlyAccess.requests.sheet.decline')}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => {
                      removal.reset();
                      setErasing(true);
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                    {t('earlyAccess.requests.sheet.delete')}
                  </Button>
                </div>
                <ConfirmDialog
                  open={erasing}
                  onOpenChange={setErasing}
                  title={t('earlyAccess.requests.sheet.deleteTitle', { email: request.email })}
                  description={t('earlyAccess.requests.sheet.deleteLead')}
                  confirmLabel={t('earlyAccess.requests.sheet.deleteConfirm')}
                  destructive
                  pending={removal.isPending}
                  error={removal.error}
                  onConfirm={() =>
                    removal.mutate(request.id, {
                      onSuccess: () => {
                        setErasing(false);
                        onClose();
                      },
                    })
                  }
                />
              </SheetFooter>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
