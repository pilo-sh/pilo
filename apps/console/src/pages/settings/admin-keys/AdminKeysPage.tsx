import { Button } from '@shadcnstack/react/components/button';
import { cn } from '@shadcnstack/react/lib/utils';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { ApiKeyCreatedDialog } from '../api-keys/ApiKeyCreatedDialog';
import { shortDay, usedAgo } from '../api-keys/api-keys.rules';
import { AdminKeyCreateSheet } from './AdminKeyCreateSheet';
import { ADMIN_KEY_SCOPE_AREAS, ADMIN_KEY_STATUS_TONES } from './admin-keys.constants';
import { useAdminKeys, useRevokeAdminKey } from './admin-keys.queries';
import { unusableScopes } from './admin-keys.rules';
import type { AdminKey, CreatedAdminKey } from './admin-keys.types';

// The application's admin API keys (ADR-024), newest first, revoked ones included: scripts and
// tools call the admin API with them, each acting with its creator's rights. Owners and admins
// list, create and revoke them; read-only admins hold neither scope and are sent back.
export function AdminKeysPage({ sheet }: { sheet?: 'new' }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const writable = useCan('write');
  const query = useAdminKeys();
  const revoke = useRevokeAdminKey();
  const [created, setCreated] = useState<CreatedAdminKey>();
  const [revoking, setRevoking] = useState<AdminKey>();

  if (!writable) return <Navigate to={routePath('admins')} replace />;

  const leave = () => void navigate(routePath('adminKeys'));
  const now = new Date();
  const day = (at: string) => shortDay(new Date(at), locale, now);
  // An area's level as the key holds it: write when it holds the area's write scope.
  const access = (key: AdminKey) =>
    ADMIN_KEY_SCOPE_AREAS.flatMap((area) => {
      if (area.write && key.scopes.includes(area.write)) {
        return [t('adminKeys.held.write', { area: t(`adminKeys.areas.${area.id}`) })];
      }
      return key.scopes.includes(area.read)
        ? [t('adminKeys.held.read', { area: t(`adminKeys.areas.${area.id}`) })]
        : [];
    }).join(', ');
  const newKey = (
    <Button asChild>
      <Link to={routePath('adminKeyNew')}>
        <Plus aria-hidden="true" />
        {t('adminKeys.add')}
      </Link>
    </Button>
  );

  const columns: DataColumn<AdminKey>[] = [
    {
      id: 'key',
      header: t('apiKeys.columns.key'),
      cell: (key) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span
            className={cn(
              'truncate font-medium',
              key.status !== 'active' && 'text-foreground-secondary',
            )}
          >
            {key.name}
          </span>
          <span className="truncate font-mono text-xs text-foreground-secondary">
            {key.prefix}…
          </span>
        </div>
      ),
    },
    {
      id: 'access',
      header: t('adminKeys.columns.access'),
      className: 'hidden md:table-cell',
      cell: (key) => {
        const lost = unusableScopes(key);
        return (
          <div className="flex flex-col gap-1">
            <span className="text-sm">{access(key)}</span>
            {lost.length > 0 && key.status === 'active' && (
              <span className="text-xs text-warning-foreground">
                {t('adminKeys.unusable', { scopes: lost.join(', ') })}
              </span>
            )}
          </div>
        );
      },
    },
    {
      id: 'createdBy',
      header: t('adminKeys.columns.createdBy'),
      className: 'hidden sm:table-cell',
      cell: (key) => (
        <div className="flex flex-col gap-0.5">
          <span className="text-sm">
            {key.createdBy ? (key.createdBy.name ?? key.createdBy.email) : t('adminKeys.removed')}
          </span>
          <span className="text-xs text-foreground-secondary">{day(key.createdAt)}</span>
        </div>
      ),
    },
    {
      id: 'lastUsed',
      header: t('apiKeys.columns.lastUsed'),
      className: 'hidden w-32 sm:table-cell',
      cell: (key) =>
        key.lastUsedAt ? (
          usedAgo(key.lastUsedAt, locale, now)
        ) : (
          <span className="text-foreground-secondary">{t('apiKeys.never')}</span>
        ),
    },
    {
      id: 'status',
      header: t('apiKeys.columns.status'),
      className: 'w-48 max-sm:w-auto',
      cell: (key) => {
        const since =
          key.status === 'revoked' && key.revokedAt
            ? day(key.revokedAt)
            : key.status === 'active' && key.expiresAt
              ? t('apiKeys.until', { date: day(key.expiresAt) })
              : undefined;
        return (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={ADMIN_KEY_STATUS_TONES[key.status]}>
              {t(`adminKeys.states.${key.status}`)}
            </StatusBadge>
            {since && <span className="text-xs text-foreground-secondary">{since}</span>}
          </div>
        );
      },
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('apiKeys.revoke')}</span>,
      className: 'w-24 text-right',
      cell: (key: AdminKey) =>
        key.status !== 'revoked' ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-foreground-secondary hover:bg-destructive/10 hover:text-destructive"
            onClick={() => {
              revoke.reset();
              setRevoking(key);
            }}
          >
            {t('apiKeys.revoke')}
            <span className="sr-only">: {key.name}</span>
          </Button>
        ) : null,
    },
  ];

  return (
    <Page title={t('adminKeys.title')} description={t('adminKeys.lead')} actions={newKey}>
      {query.isError ? (
        <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={query.data}
          rowKey={(key) => key.id}
          loading={query.isPending}
          empty={{
            title: t('adminKeys.emptyTitle'),
            description: t('adminKeys.emptyLead'),
            action: newKey,
          }}
        />
      )}
      {query.data && (
        <p className="-mt-3 text-sm text-foreground-secondary">{t('adminKeys.note')}</p>
      )}

      <AdminKeyCreateSheet
        open={sheet === 'new' && !created}
        onOpenChange={(open) => !open && leave()}
        onCreated={setCreated}
      />
      <ApiKeyCreatedDialog
        apiKey={created}
        onDone={() => {
          setCreated(undefined);
          leave();
        }}
      />
      <ConfirmDialog
        open={Boolean(revoking)}
        onOpenChange={(open) => !open && setRevoking(undefined)}
        title={t('apiKeyRevoke.title', { name: revoking?.name ?? '' })}
        description={t('adminKeys.revokeLead')}
        confirmLabel={t('apiKeyRevoke.submit')}
        destructive
        pending={revoke.isPending}
        error={revoke.error}
        onConfirm={() =>
          revoking && revoke.mutate(revoking.id, { onSuccess: () => setRevoking(undefined) })
        }
      />
    </Page>
  );
}
