import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@shadcnstack/react/components/card';
import { CircleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { errorKey } from '@/lib/errors';
import { queryClient } from '@/lib/query-client.constants';
import type { AdminRole } from '@/session/session.types';
import { currentApplication } from '@/session/session';
import { ME_QUERY_KEY } from '@/session/session.constants';
import { useChangeAdminRole } from './admins.queries';
import type { ApplicationAdmin } from './admins.types';
import { RoleSelect } from './RoleSelect';

// An admin's role, changed in place. It applies to their open sessions at once: changing one's
// own reloads this session, and an owner who is one no more leaves for the list (this page is the
// owners'). Nothing is held back beforehand: the API says when the last owner would be lost.
export function AdminRoleCard({ admin, self }: { admin: ApplicationAdmin; self: boolean }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const change = useChangeAdminRole();
  const [role, setRole] = useState<AdminRole>(admin.role);
  const [saved, setSaved] = useState(false);
  const dirty = role !== admin.role;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!dirty || change.isPending) return;
    setSaved(false);
    change.mutate(
      { id: admin.id, role },
      {
        onSuccess: async () => {
          setSaved(true);
          if (!self) return;
          // One's role is per application: /me says the new one in the open application.
          await queryClient.refetchQueries({ queryKey: ME_QUERY_KEY });
          if (currentApplication()?.role !== 'owner') void navigate(routePath('admins'));
        },
      },
    );
  };

  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle>
            <label htmlFor="admin-role">{t('admin.roleTitle')}</label>
          </CardTitle>
          <CardDescription>{self ? t('admin.roleSelfHint') : t('admin.roleHint')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <RoleSelect
            id="admin-role"
            className="w-full sm:w-80"
            value={role}
            onChange={(next) => {
              setRole(next);
              setSaved(false);
              change.reset();
            }}
          />
          {change.isError && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>{t('admin.roleFailed')}</AlertTitle>
              <AlertDescription>{t(errorKey(change.error))}</AlertDescription>
            </Alert>
          )}
        </CardContent>
        <CardFooter className="justify-end gap-3 border-t border-border">
          {saved && !dirty && (
            <span role="status" className="text-sm text-foreground-secondary">
              {t('admin.roleDone')}
            </span>
          )}
          <Button type="submit" size="sm" disabled={!dirty || change.isPending}>
            {change.isPending ? t('patterns.saving') : t('admin.roleSubmit')}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
