import { Button } from '@pilo/ui/components/button';
import { Plus } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { useConsoleMode } from '@/mode/mode';
import type { ConsoleLocale } from '@/i18n/i18n.types';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { useAdmin } from '@/session/session';
import { AdminAddSheet } from './AdminAddSheet';
import { useAdmins } from './admins.queries';
import type { ApplicationAdmin } from './admins.types';

// Today's sign-ins show their time, older ones their day.
function signedIn(locale: ConsoleLocale, at: string, today: (time: string) => string): string {
  const date = new Date(at);
  if (date.toDateString() !== new Date().toDateString()) return formatDate(locale, date);
  return today(new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(date));
}

// The people who administer the open application: every role sees them, with their role in it.
// Self-hosted, owners add and manage them, and the "new" route opens the add sheet over the list.
// In cloud mode nobody does (`manageAdmins`): the page is the list alone, and who has access is
// the application's workspace's team, which the page links to.
export function AdminsPage({ sheet }: { sheet?: 'new' }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const me = useAdmin();
  const canManage = useCan('manageAdmins');
  const admins = useAdmins();
  const cloud = useConsoleMode().kind === 'cloud';

  if (sheet === 'new' && !canManage) return <Navigate to={routePath('admins')} replace />;

  const columns: DataColumn<ApplicationAdmin>[] = [
    {
      id: 'admin',
      header: t('admins.columns.admin'),
      cell: (admin) => (
        <div className="flex min-w-0 items-center gap-3">
          <EntityAvatar
            seed={admin.id}
            label={admin.name || admin.email}
            shape="circle"
            size="md"
          />
          <div className="min-w-0">
            <p className="flex min-w-0 items-center gap-2 font-medium">
              <span className="truncate">{admin.name}</span>
              {admin.id === me.id && <StatusBadge tone="neutral">{t('admins.you')}</StatusBadge>}
            </p>
            <p className="truncate text-sm text-foreground-secondary">{admin.email}</p>
            <p className="text-sm text-foreground-secondary sm:hidden">
              {t(`roles.${admin.role}`)}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'role',
      header: t('admins.columns.role'),
      className: 'hidden w-44 sm:table-cell',
      cell: (admin) => t(`roles.${admin.role}`),
    },
    {
      id: 'signedIn',
      header: t('admins.columns.signedIn'),
      cell: (admin) =>
        admin.lastSignedInAt
          ? signedIn(locale, admin.lastSignedInAt, (time) => t('admins.today', { time }))
          : t('admins.neverSignedIn'),
      className: 'hidden w-52 sm:table-cell',
    },
  ];
  // Owners manage each admin; the others see no action at all.
  if (canManage) {
    columns.push({
      id: 'manage',
      header: <span className="sr-only">{t('admins.manage')}</span>,
      className: 'hidden w-24 text-right sm:table-cell',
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
        cloud ? (
          <Button asChild variant="outline">
            <Link to={routePath('workspaceTeam')}>{t('admins.team')}</Link>
          </Button>
        ) : (
          canManage && (
            <Button asChild>
              <Link to={routePath('adminNew')}>
                <Plus aria-hidden="true" />
                {t('admins.add')}
              </Link>
            </Button>
          )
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
