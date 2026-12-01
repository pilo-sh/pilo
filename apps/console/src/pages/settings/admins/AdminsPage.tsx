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
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0">
            {canManage ? (
              <Link
                to={routePath('admin', { id: admin.id })}
                className="block truncate font-medium hover:underline"
              >
                {admin.name}
              </Link>
            ) : (
              <p className="truncate font-medium">{admin.name}</p>
            )}
            <p className="truncate text-xs text-muted-foreground">{admin.email}</p>
          </div>
          {admin.id === me.id && <StatusBadge tone="neutral">{t('admins.you')}</StatusBadge>}
        </div>
      ),
    },
    { id: 'role', header: t('admins.columns.role'), cell: (admin) => t(`roles.${admin.role}`) },
    {
      id: 'signedIn',
      header: t('admins.columns.signedIn'),
      cell: (admin) =>
        admin.lastSignedInAt
          ? signedIn(locale, admin.lastSignedInAt, (time) => t('admins.today', { time }))
          : t('admins.neverSignedIn'),
      className: 'text-muted-foreground',
    },
  ];

  return (
    <Page
      title={t('admins.title')}
      description={t('admins.lead')}
      actions={
        canManage && (
          <Button asChild size="sm">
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
