import { Badge } from '@shadcnstack/react/components/badge';
import { Button } from '@shadcnstack/react/components/button';
import { Lock, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { PageTabs } from '@/components/patterns/PageTabs';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { formatNumber } from '@/lib/format';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { useCan } from '@/lib/roles';
import { ROLE_PERMISSIONS_SHOWN } from './roles.constants';
import { isOwnerRole, sortRoles } from './roles.form';
import { useDeleteRole, usePermissionCatalog, useRoles } from './roles.queries';
import { RoleSheet } from './RoleSheet';
import type { PlatformRole, RoleScope } from './roles.types';

// The roles screen, one tab per scope: what members can do in the customer's organizations or
// projects. Built-in roles come first; the owner holds every permission and is never changed; a
// custom role may be deleted once nobody holds it. `sheet` opens a role's sheet over its tab: a
// new one (`?scope=project` picks a project role first) or the role of the address.
export function RolesPage({
  scope: tabScope,
  sheet,
}: {
  scope?: RoleScope;
  sheet?: 'new' | 'edit';
}) {
  const { t, locale } = useI18n();
  const editable = useCan('write');
  const navigate = useNavigate();
  const { role: roleId } = useParams();
  const [search] = useSearchParams();
  const roles = useRoles();
  const catalog = usePermissionCatalog();
  const remove = useDeleteRole();
  const [deleting, setDeleting] = useState<PlatformRole>();

  const stored = sheet === 'edit' ? roles.data?.find((one) => one.id === roleId) : undefined;
  const scope: RoleScope =
    tabScope ??
    (sheet === 'edit'
      ? (stored?.scope ?? 'organization')
      : search.get('scope') === 'project'
        ? 'project'
        : 'organization');

  if (sheet && !editable) return <Navigate to={routePath('roles')} replace />;
  if (sheet === 'edit' && roles.data && (!stored || isOwnerRole(stored))) {
    return <Navigate to={routePath('roles')} replace />;
  }

  const close = (kind: RoleScope = scope) =>
    void navigate(routePath(kind === 'project' ? 'projectRoles' : 'roles'));
  const editHref = (role: PlatformRole) =>
    editable && !isOwnerRole(role) ? routePath('role', { role: role.id }) : undefined;
  const add = `${routePath('roleNew')}${scope === 'project' ? '?scope=project' : ''}`;

  const columns: DataColumn<PlatformRole>[] = [
    {
      id: 'role',
      header: t('memberRoles.role'),
      className: 'w-52',
      cell: (role) => {
        const href = editHref(role);
        return (
          <div className="flex flex-col">
            {href ? (
              <Link to={href} className="font-medium break-words hover:underline">
                {role.name}
              </Link>
            ) : (
              <span className="font-medium break-words">{role.name}</span>
            )}
            {role.key ? (
              <span className="font-mono text-xs text-foreground-secondary">{role.key}</span>
            ) : (
              <span className="text-xs text-foreground-secondary">
                {t('memberRoles.customRole')}
              </span>
            )}
          </div>
        );
      },
    },
    {
      id: 'permissions',
      header: t('memberRoles.permissions'),
      cell: (role) => {
        if (isOwnerRole(role)) {
          return (
            <span className="flex items-center gap-1.5 text-xs text-foreground-secondary">
              <Lock className="size-3.5" aria-hidden="true" />
              {t('memberRoles.everyPermission')}
            </span>
          );
        }
        if (!role.permissions.length) {
          return (
            <span className="text-xs text-foreground-secondary">
              {t('memberRoles.noPermission')}
            </span>
          );
        }
        const hidden = role.permissions.length - ROLE_PERMISSIONS_SHOWN;
        return (
          <ul className="flex flex-wrap items-center gap-1.5" title={role.permissions.join(', ')}>
            {role.permissions.slice(0, ROLE_PERMISSIONS_SHOWN).map((permission) => (
              <li key={permission}>
                <Badge variant="muted" size="sm" className="font-mono">
                  {permission}
                </Badge>
              </li>
            ))}
            {hidden > 0 && (
              <li className="text-xs text-foreground-secondary">
                {t('memberRoles.more', { count: hidden })}
              </li>
            )}
          </ul>
        );
      },
    },
    {
      id: 'members',
      header: t('memberRoles.members'),
      numeric: true,
      className: 'w-24',
      cell: (role) => (
        <span className="tabular-nums">{formatNumber(locale, role.memberCount)}</span>
      ),
    },
    {
      id: 'type',
      header: t('memberRoles.type'),
      className: 'w-28',
      cell: (role) => (
        <StatusBadge tone={role.key ? 'neutral' : 'info'}>
          {t(role.key ? 'memberRoles.builtIn' : 'memberRoles.custom')}
        </StatusBadge>
      ),
    },
  ];
  if (editable) {
    columns.push({
      id: 'actions',
      header: <span className="sr-only">{t('memberRoles.actions')}</span>,
      className: 'w-40 text-right',
      cell: (role) => {
        const href = editHref(role);
        return (
          <div className="flex items-center justify-end gap-1">
            {href && (
              <Button asChild variant="ghost" size="sm">
                <Link to={href} aria-label={t('memberRoles.editNamed', { name: role.name })}>
                  {t('memberRoles.edit')}
                </Link>
              </Button>
            )}
            {!role.key && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                aria-label={t('memberRoles.deleteNamed', { name: role.name })}
                onClick={() => {
                  remove.reset();
                  setDeleting(role);
                }}
              >
                {t('memberRoles.delete')}
              </Button>
            )}
          </div>
        );
      },
    });
  }

  return (
    <Page
      title={t('memberRoles.title')}
      description={t('memberRoles.lead')}
      actions={
        editable && (
          <Button asChild>
            <Link to={add}>
              <Plus aria-hidden="true" />
              {t('memberRoles.add')}
            </Link>
          </Button>
        )
      }
    >
      <PageTabs
        label={t('memberRoles.title')}
        active={scope}
        tabs={[
          { id: 'organization', to: routePath('roles'), label: t('memberRoles.tabs.organization') },
          { id: 'project', to: routePath('projectRoles'), label: t('memberRoles.tabs.project') },
        ]}
      />
      {roles.isError ? (
        <ErrorAlert error={roles.error} onRetry={() => void roles.refetch()} />
      ) : (
        <div className="flex flex-col gap-3">
          <DataTable
            columns={columns}
            rows={roles.data && sortRoles(roles.data, scope)}
            rowKey={(role) => role.id}
            // A row without a page (the owner role) gives no address.
            rowHref={editable ? (role) => editHref(role) ?? '' : undefined}
            loading={roles.isPending}
            empty={{
              title: t('memberRoles.empty'),
              action: editable && (
                <Button asChild variant="outline" size="sm">
                  <Link to={add}>
                    <Plus aria-hidden="true" />
                    {t('memberRoles.add')}
                  </Link>
                </Button>
              ),
            }}
          />
          <p className="text-[13px] text-foreground-secondary">{t('memberRoles.note')}</p>
        </div>
      )}

      {catalog.isError && sheet ? (
        <ErrorAlert error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : null}
      {sheet === 'new' && catalog.data && (
        <RoleSheet scope={scope} catalog={catalog.data} onClose={close} />
      )}
      {stored && catalog.data && !isOwnerRole(stored) && (
        <RoleSheet
          key={stored.id}
          scope={stored.scope}
          catalog={catalog.data}
          stored={stored}
          onClose={close}
        />
      )}

      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(undefined)}
          title={t('memberRoles.deleteTitle', { name: deleting.name })}
          description={t('memberRoles.deleteConfirm', { name: deleting.name })}
          confirmLabel={t('memberRoles.confirmDelete')}
          destructive
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() =>
            remove.mutate(deleting.id, {
              onSuccess: () => setDeleting(undefined),
              onError: (failure) => {
                if (failure instanceof ApiError && failure.code === 'ROLE_NOT_FOUND') {
                  setDeleting(undefined);
                }
              },
            })
          }
        />
      )}
    </Page>
  );
}
