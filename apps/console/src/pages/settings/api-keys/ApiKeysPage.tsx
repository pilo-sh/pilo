import { Badge } from '@pilo/ui/components/badge';
import { Button } from '@pilo/ui/components/button';
import { cn } from '@pilo/ui/lib/utils';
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
import { ApiKeyCreateSheet } from './ApiKeyCreateSheet';
import { ApiKeyCreatedDialog } from './ApiKeyCreatedDialog';
import { ApiKeyEditSheet } from './ApiKeyEditSheet';
import { API_KEY_SCOPES_SHOWN, API_KEY_STATE_TONES } from './api-keys.constants';
import { useApiKeys, useRevokeApiKey } from './api-keys.queries';
import { apiKeyState, shortDay, usedAgo } from './api-keys.rules';
import type { ApiKey, CreatedApiKey } from './api-keys.types';

// The instance's API keys, newest first: every role sees them; owners and admins create, edit
// (name and scopes) and revoke them. The "new" route opens the create sheet over the list; once created, the key is
// shown once, and Done goes back to the list.
export function ApiKeysPage({ sheet }: { sheet?: 'new' }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const writable = useCan('write');
  const query = useApiKeys();
  const revoke = useRevokeApiKey();
  const [created, setCreated] = useState<CreatedApiKey>();
  const [revoking, setRevoking] = useState<ApiKey>();
  const [editing, setEditing] = useState<ApiKey>();

  if (sheet === 'new' && !writable) return <Navigate to={routePath('apiKeys')} replace />;

  const leave = () => void navigate(routePath('apiKeys'));
  const now = new Date();
  const day = (at: string) => shortDay(new Date(at), locale, now);
  const newKey = writable ? (
    <Button asChild>
      <Link to={routePath('apiKeyNew')}>
        <Plus aria-hidden="true" />
        {t('apiKeys.add')}
      </Link>
    </Button>
  ) : undefined;

  const columns: DataColumn<ApiKey>[] = [
    {
      id: 'key',
      header: t('apiKeys.columns.key'),
      cell: (key) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span
            className={cn(
              'truncate font-medium',
              apiKeyState(key, now) !== 'active' && 'text-foreground-secondary',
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
      id: 'scopes',
      header: t('apiKeys.columns.scopes'),
      className: 'hidden md:table-cell',
      cell: (key) => (
        <ul className="flex flex-wrap items-center gap-1.5">
          {key.scopes.slice(0, API_KEY_SCOPES_SHOWN).map((scope) => (
            <li key={scope}>
              <Badge variant="muted" size="sm" className="font-mono">
                {scope}
              </Badge>
            </li>
          ))}
          {key.scopes.length > API_KEY_SCOPES_SHOWN && (
            <li className="text-xs text-foreground-secondary" title={key.scopes.join(', ')}>
              {t('apiKeys.more', { count: key.scopes.length - API_KEY_SCOPES_SHOWN })}
            </li>
          )}
        </ul>
      ),
    },
    {
      id: 'created',
      header: t('apiKeys.columns.created'),
      className: 'hidden w-28 sm:table-cell',
      cell: (key) => day(key.createdAt),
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
        const state = apiKeyState(key, now);
        // Until when an active key runs, or since when a revoked one stopped.
        const since =
          state === 'revoked' && key.revokedAt
            ? day(key.revokedAt)
            : state === 'active' && key.expiresAt
              ? t('apiKeys.until', { date: day(key.expiresAt) })
              : undefined;
        return (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={API_KEY_STATE_TONES[state]}>
              {t(`apiKeys.states.${state}`)}
            </StatusBadge>
            {since && <span className="text-xs text-foreground-secondary">{since}</span>}
          </div>
        );
      },
    },
    ...(writable
      ? [
          {
            id: 'actions',
            header: <span className="sr-only">{t('apiKeys.actions')}</span>,
            className: 'w-40 text-right',
            cell: (key: ApiKey) =>
              apiKeyState(key, now) === 'active' ? (
                <div className="flex justify-end gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-foreground-secondary"
                    onClick={() => setEditing(key)}
                  >
                    {t('apiKeys.edit')}
                    <span className="sr-only">: {key.name}</span>
                  </Button>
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
                </div>
              ) : null,
          },
        ]
      : []),
  ];

  return (
    <Page title={t('apiKeys.title')} description={t('apiKeys.lead')} actions={newKey}>
      {query.isError ? (
        <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={query.data}
          rowKey={(key) => key.id}
          loading={query.isPending}
          empty={{
            title: t('apiKeys.emptyTitle'),
            description: t('apiKeys.emptyLead'),
            action: newKey,
          }}
        />
      )}
      {query.data && <p className="-mt-3 text-sm text-foreground-secondary">{t('apiKeys.note')}</p>}

      {writable && (
        <ApiKeyCreateSheet
          open={sheet === 'new' && !created}
          onOpenChange={(open) => !open && leave()}
          onCreated={setCreated}
        />
      )}
      <ApiKeyCreatedDialog
        apiKey={created}
        onDone={() => {
          setCreated(undefined);
          leave();
        }}
      />
      {writable && editing && (
        <ApiKeyEditSheet
          key={editing.id}
          apiKey={editing}
          onOpenChange={(open) => !open && setEditing(undefined)}
        />
      )}
      <ConfirmDialog
        open={Boolean(revoking)}
        onOpenChange={(open) => !open && setRevoking(undefined)}
        title={t('apiKeyRevoke.title', { name: revoking?.name ?? '' })}
        description={t('apiKeyRevoke.lead')}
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
