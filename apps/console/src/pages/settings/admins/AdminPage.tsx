import { Navigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { DetailsList } from '@/components/patterns/DetailsList';
import { Page } from '@/components/patterns/Page';
import type { DetailItem } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { QueryState } from '@/components/patterns/QueryState';
import { useI18n } from '@/i18n/i18n';
import { formatDate, formatDateTime } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { useAdmin } from '@/session/session';
import { AdminRemoveCard } from './AdminRemoveCard';
import { AdminRoleCard } from './AdminRoleCard';
import { initials } from './admins.rules';
import { useAdmins } from './admins.queries';

// One admin, an owner's page (the others go back to the list): who they are, their role, then the
// danger zone; their details in the right column. The instance keeps at least one owner: the last one is not removed.
export function AdminPage() {
  const { t, locale } = useI18n();
  const { id = '' } = useParams();
  const me = useAdmin();
  const canManage = useCan('manageAdmins');
  const admins = useAdmins();
  const back = { to: routePath('admins'), label: t('admins.title') };

  if (!canManage) return <Navigate to={routePath('admins')} replace />;

  return (
    <QueryState query={admins}>
      {(list) => {
        const admin = list.find((one) => one.id === id);
        if (!admin) {
          return (
            <Page title={t('admin.notFound')} description={t('admin.notFoundText')} back={back} />
          );
        }
        const self = admin.id === me.id;
        const lastOwner =
          admin.role === 'owner' && list.filter((one) => one.role === 'owner').length === 1;
        const details: DetailItem[] = [
          { id: 'email', label: t('adminNew.email'), value: admin.email, copy: admin.email },
          { id: 'role', label: t('admins.columns.role'), value: t(`roles.${admin.role}`) },
          {
            id: 'signedIn',
            label: t('admins.columns.signedIn'),
            value: admin.lastSignedInAt
              ? formatDateTime(locale, admin.lastSignedInAt)
              : t('admins.neverSignedIn'),
          },
          { id: 'since', label: t('admin.added'), value: formatDate(locale, admin.createdAt) },
          {
            id: 'id',
            label: t('admin.id'),
            value: <span className="font-mono text-xs">{admin.id}</span>,
            copy: admin.id,
          },
        ];
        return (
          <Page
            width="narrow"
            back={back}
            title={
              <span className="flex items-center gap-3">
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-sm font-semibold text-foreground"
                  aria-hidden="true"
                >
                  {initials(admin.name)}
                </span>
                {admin.name}
              </span>
            }
            badges={self && <StatusBadge tone="neutral">{t('admins.you')}</StatusBadge>}
            description={admin.email}
          >
            <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_15rem] md:items-start">
              <div className="flex min-w-0 flex-col gap-6">
                <AdminRoleCard admin={admin} self={self} />
                <AdminRemoveCard admin={admin} self={self} lastOwner={lastOwner} />
              </div>
              <DetailsList title={t('admin.details')} items={details} />
            </div>
          </Page>
        );
      }}
    </QueryState>
  );
}
