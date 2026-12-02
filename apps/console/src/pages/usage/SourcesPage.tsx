import { Button } from '@shadcnstack/react/components/button';
import { KeyRound, Plus, Server } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { SourceKeyChip } from './SourceKeyChip';
import { SourceSheet } from './SourceSheet';
import { Code } from './UsageParts';
import { useApiKeys, useSources } from './usage.queries';
import { sourceKeys } from './usage.rules';
import type { UsageSource } from './usage.types';

// The backends allowed to report usage: each source with the API keys it reports with and its
// status. A key reports for one source at most; a source without a working key cannot report.
// The "new" and "edit" routes open the source's sheet over this list.
export function SourcesPage({ mode }: { mode: 'list' | 'new' | 'edit' }) {
  const { t } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const params = useParams();
  const sources = useSources();
  const apiKeys = useApiKeys();
  const list = routePath('sources');
  const editing =
    mode === 'edit' ? sources.data?.find((one) => one.key === params.source) : undefined;

  // A read-only admin, or a source that does not exist, goes back to the list.
  if (mode !== 'list' && !can) return <Navigate to={list} replace />;
  if (mode === 'edit' && sources.data && !editing) return <Navigate to={list} replace />;

  const close = () => void navigate(list);
  const failed = sources.error ?? apiKeys.error;
  const addButton = can && (
    <Button asChild>
      <Link to={routePath('sourceNew')}>
        <Plus aria-hidden="true" />
        {t('sources.add')}
      </Link>
    </Button>
  );

  return (
    <Page
      title={t('sources.title')}
      description={t('sources.lead')}
      actions={sources.data?.length ? addButton : undefined}
    >
      {failed ? (
        <ErrorAlert
          error={failed}
          onRetry={() => void Promise.all([sources.refetch(), apiKeys.refetch()])}
        />
      ) : sources.data?.length === 0 ? (
        <EmptyState
          icon={Server}
          title={t('sources.empty.title')}
          description={t('sources.empty.lead')}
          action={addButton}
        />
      ) : (
        <>
          <DataTable<UsageSource>
            columns={[
              {
                id: 'source',
                header: t('sources.source'),
                className: 'w-56',
                cell: (source) => (
                  <div className="flex min-w-0 flex-col items-start gap-1">
                    <span className="font-medium break-words">{source.displayName}</span>
                    <Code>{source.key}</Code>
                  </div>
                ),
              },
              {
                id: 'keys',
                header: t('sources.keys.title'),
                className: 'whitespace-normal',
                cell: (source) =>
                  source.credentials.length ? (
                    <ul className="flex flex-wrap gap-1.5">
                      {sourceKeys(source.credentials, apiKeys.data ?? []).map((item) => (
                        <li key={item.id} className="max-w-full">
                          <SourceKeyChip item={item} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-[13px] text-foreground-secondary">
                      {t('sources.keys.none')}
                    </span>
                  ),
              },
              {
                id: 'status',
                header: t('sources.status'),
                className: 'w-28',
                cell: (source) => (
                  <StatusBadge tone={source.active ? 'success' : 'neutral'}>
                    {t(source.active ? 'sources.active' : 'sources.inactive')}
                  </StatusBadge>
                ),
              },
              ...(can
                ? [
                    {
                      id: 'actions',
                      header: <span className="sr-only">{t('sources.actions')}</span>,
                      className: 'w-24 text-right',
                      cell: (source: UsageSource) => (
                        <Link
                          to={routePath('source', { source: source.key })}
                          className="text-sm font-medium text-brand-text hover:underline"
                          aria-label={t('sources.manageNamed', { name: source.displayName })}
                        >
                          {t('sources.manage')}
                        </Link>
                      ),
                    },
                  ]
                : []),
            ]}
            rows={sources.data && apiKeys.data ? sources.data : undefined}
            rowKey={(source) => source.key}
            {...(can ? { rowHref: (source) => routePath('source', { source: source.key }) } : {})}
            empty={{
              title: t('sources.empty.title'),
              description: t('sources.empty.lead'),
              ...(can
                ? {
                    action: (
                      <Button asChild>
                        <Link to={routePath('sourceNew')}>
                          <Plus aria-hidden="true" />
                          {t('sources.add')}
                        </Link>
                      </Button>
                    ),
                  }
                : {}),
            }}
          />
          {sources.data?.length ? (
            <p className="flex items-start gap-2 text-[13px] text-foreground-secondary">
              <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t('sources.rotate')}
            </p>
          ) : null}
        </>
      )}
      {sources.data && apiKeys.data && mode === 'new' && (
        <SourceSheet sources={sources.data} apiKeys={apiKeys.data} onClose={close} />
      )}
      {sources.data && apiKeys.data && editing && (
        <SourceSheet
          key={editing.key}
          source={editing}
          sources={sources.data}
          apiKeys={apiKeys.data}
          onClose={close}
        />
      )}
    </Page>
  );
}
