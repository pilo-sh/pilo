import { Button } from '@shadcnstack/react/components/button';
import { Plus } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import type { ConsoleLocale } from '@/i18n/i18n.types';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { useAdmin } from '@/session/session';
import { AdminAddSheet } from './AdminAddSheet';
import { useAdmins } from './admins.queries';
import { initials } from './admins.rules';
import type { InstanceAdmin } from './admins.types';

// Today's sign-ins show their time, older ones their day.
function signedIn(locale: ConsoleLocale, at: string, today: (time: string) => string): string {
  const date = new Date(at);
  if (date.toDateString() !== new Date().toDateString()) return formatDate(locale, date);
  return today(new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(date));
}

// The people who sign in to this console: every role sees them, owners add and manage them. The
// "new" route opens the add sheet over the list (owners only).
export function AdminsPage({ sheet }: { sheet?: 'new' }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const me = useAdmin();
  const canManage = useCan('manageAdmins');
  const admins = useAdmins();

  if (sheet === 'new' && !canManage) return <Navigate to={routePath('admins')} replace />;

  const columns: DataColumn<InstanceAdmin>[] = [
    {
      id: 'admin',
      header: t('admins.columns.admin'),
      cell: (admin) => (
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-xs font-semibold text-foreground"
            aria-hidden="true"
          >
            {initials(admin.name)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium">{admin.name}</p>
            <p className="truncate text-[13px] text-foreground-secondary">{admin.email}</p>
          </div>
          {admin.id === me.id && <StatusBadge tone="neutral">{t('admins.you')}</StatusBadge>}
        </div>
      ),
    },
    {
      id: 'role',
      header: t('admins.columns.role'),
      className: 'w-44',
      cell: (admin) => t(`roles.${admin.role}`),
    },
    {
      id: 'signedIn',
      header: t('admins.columns.signedIn'),
      cell: (admin) =>
        admin.lastSignedInAt
          ? signedIn(locale, admin.lastSignedInAt, (time) => t('admins.today', { time }))
          : t('admins.neverSignedIn'),
      className: 'w-52',
    },
  ];
  // Owners manage each admin; the others see no action at all.
  if (canManage) {
    columns.push({
      id: 'manage',
      header: <span className="sr-only">{t('admins.manage')}</span>,
      className: 'w-24 text-right',
      cell: (admin) => (
        <Button asChild variant="ghost" size="sm">
          <Link
            to={routePath('admin', { id: admin.id })}
            aria-label={t('admins.manageNamed', { name: admin.name })}
          >
            {t('admins.manage')}
          </Link>
        </Button>
      ),
    });
  }

  return (
    <Page
      width="narrow"
      title={t('admins.title')}
      description={t('admins.lead')}
      actions={
        canManage && (
          <Button asChild>
            <Link to={routePath('adminNew')}>
              <Plus aria-hidden="true" />
              {t('admins.add')}
            </Link>
          </Button>
        )
      }
    >
      {admins.isError ? (
        <ErrorAlert error={admins.error} onRetry={() => void admins.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={admins.data}
          rowKey={(admin) => admin.id}
          rowHref={canManage ? (admin) => routePath('admin', { id: admin.id }) : undefined}
          loading={admins.isPending}
          empty={{ title: t('admins.title') }}
        />
      )}
      {sheet === 'new' && <AdminAddSheet onClose={() => void navigate(routePath('admins'))} />}
    </Page>
  );
}
