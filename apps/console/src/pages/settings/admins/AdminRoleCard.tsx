import { useState } from 'react';
import { useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { queryClient } from '@/lib/query-client.constants';
import type { AdminRole, ConsoleSession } from '@/session/session.types';
import { SESSION_QUERY_KEY } from '@/session/session.constants';
import { useChangeAdminRole } from './admins.queries';
import type { InstanceAdmin } from './admins.types';
import { RoleChoices } from './RoleChoices';

// An admin's role. It applies to their open sessions at once: changing one's own reloads this
// session, and an owner who is one no more leaves for the list (this page is the owners').
export function AdminRoleCard({
  admin,
  self,
  lastOwner,
}: {
  admin: InstanceAdmin;
  self: boolean;
  lastOwner: boolean;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const change = useChangeAdminRole();
  const [role, setRole] = useState<AdminRole>(admin.role);
  const [saved, setSaved] = useState(false);

  const submit = () => {
    setSaved(false);
    change.mutate(
      { id: admin.id, role },
      {
        onSuccess: async () => {
          setSaved(true);
          if (!self) return;
          await queryClient.refetchQueries({ queryKey: SESSION_QUERY_KEY });
          const session = queryClient.getQueryData<ConsoleSession | null>(SESSION_QUERY_KEY);
          if (session && session.admin.role !== 'owner') void navigate(routePath('admins'));
        },
      },
    );
  };

  return (
    <SettingsCard
      title={<span id="admin-role-title">{t('admin.roleTitle')}</span>}
      description={
        lastOwner ? t('admin.lastOwnerHint') : self ? t('admin.roleSelfHint') : t('admin.roleHint')
      }
      onSubmit={submit}
      dirty={role !== admin.role}
      pending={change.isPending}
      error={change.error}
      saved={saved}
      submitLabel={t('admin.roleSubmit')}
    >
      <RoleChoices
        value={role}
        onChange={(next) => {
          setRole(next);
          setSaved(false);
        }}
        labelledby="admin-role-title"
        locked={(choice) => lastOwner && choice !== 'owner'}
      />
    </SettingsCard>
  );
}
