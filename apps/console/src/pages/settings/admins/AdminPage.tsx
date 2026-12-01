import { Navigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { useAdmin } from '@/session/session';
import { AdminRemoveCard } from './AdminRemoveCard';
import { AdminRoleCard } from './AdminRoleCard';
import { useAdmins } from './admins.queries';

// One admin, an owner's page (the others go back to the list): their role, then the danger zone.
// The instance keeps at least one owner: the last one can neither stop being one nor be removed.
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
        return (
          <Page
            title={admin.name}
            description={`${admin.email} · ${t('admin.since', { date: formatDate(locale, admin.createdAt) })}`}
            back={back}
            meta={
              <>
                <StatusBadge tone={admin.role === 'owner' ? 'brand' : 'neutral'}>
                  {t(`roles.${admin.role}`)}
                </StatusBadge>
                {self && <StatusBadge tone="neutral">{t('admins.you')}</StatusBadge>}
              </>
            }
          >
            <div className="flex max-w-3xl flex-col gap-6">
              <AdminRoleCard admin={admin} self={self} lastOwner={lastOwner} />
              <AdminRemoveCard admin={admin} self={self} lastOwner={lastOwner} />
            </div>
          </Page>
        );
      }}
    </QueryState>
  );
}
