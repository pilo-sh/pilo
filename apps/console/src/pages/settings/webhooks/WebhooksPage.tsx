import { Badge } from '@shadcnstack/react/components/badge';
import { Button } from '@shadcnstack/react/components/button';
import { Plus, Webhook } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page, Section } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { useManagesInstance } from '@/mode/mode';
import { WebhookEndpointSheet } from './WebhookEndpointSheet';
import { WebhookSecretDialog } from './WebhookSecretDialog';
import { WebhookSettingsSection } from './WebhookSettingsSection';
import { WebhookStatusBadge } from './WebhookStatusBadge';
import { WEBHOOK_EVENTS_SHOWN } from './webhooks.constants';
import { useWebhookEndpoints } from './webhooks.queries';
import type { WebhookEndpoint, WebhookEndpointWithSecret } from './webhooks.types';

// The endpoints Pilo sends signed events to, oldest first, then the instance's webhook settings
// where the people who sign in manage the instance (self-hosted mode). Every role sees them;
// owners and admins add and change them. The "new" route opens
// the sheet over the list; once added, the signing secret is shown once, and Done opens the
// endpoint's page.
export function WebhooksPage({ sheet }: { sheet?: 'new' }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const writable = useCan('write');
  const instance = useManagesInstance();
  const query = useWebhookEndpoints();
  const [created, setCreated] = useState<WebhookEndpointWithSecret>();

  if (sheet === 'new' && !writable) return <Navigate to={routePath('webhooks')} replace />;

  const add = writable ? (
    <Button asChild>
      <Link to={routePath('webhookNew')}>
        <Plus aria-hidden="true" />
        {t('webhooks.add')}
      </Link>
    </Button>
  ) : undefined;

  const columns: DataColumn<WebhookEndpoint>[] = [
    {
      id: 'url',
      header: t('webhooks.columns.url'),
      className: 'max-w-0 w-full',
      cell: (endpoint) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            to={endpointPath(endpoint)}
            className="truncate font-mono text-xs font-medium text-foreground hover:underline"
            title={endpoint.url}
          >
            {endpoint.url}
          </Link>
          {endpoint.description && (
            <span className="truncate text-xs text-foreground-secondary">
              {endpoint.description}
            </span>
          )}
        </div>
      ),
    },
    {
      id: 'events',
      header: t('webhooks.columns.events'),
      className: 'hidden md:table-cell',
      cell: (endpoint) => (
        <ul
          className="flex flex-nowrap items-center gap-1.5"
          title={endpoint.eventTypes.join(', ')}
        >
          {endpoint.eventTypes.slice(0, WEBHOOK_EVENTS_SHOWN).map((type) => (
            <li key={type}>
              <Badge variant="muted" size="sm" className="font-mono whitespace-nowrap">
                {type}
              </Badge>
            </li>
          ))}
          {endpoint.eventTypes.length > WEBHOOK_EVENTS_SHOWN && (
            <li className="text-xs whitespace-nowrap text-foreground-secondary tabular-nums">
              {t('webhooks.more', { count: endpoint.eventTypes.length - WEBHOOK_EVENTS_SHOWN })}
            </li>
          )}
        </ul>
      ),
    },
    {
      id: 'status',
      header: t('webhooks.columns.status'),
      className: 'whitespace-nowrap',
      cell: (endpoint) => <WebhookStatusBadge endpoint={endpoint} />,
    },
    {
      id: 'created',
      header: t('webhooks.columns.created'),
      className: 'hidden whitespace-nowrap tabular-nums sm:table-cell',
      cell: (endpoint) => formatDate(locale, endpoint.createdAt),
    },
  ];

  return (
    <Page title={t('webhooks.title')} description={t('webhooks.lead')} actions={add}>
      <Section title={t('webhooks.endpoints')}>
        {query.isError ? (
          <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <DataTable
            columns={columns}
            rows={query.data}
            rowKey={(endpoint) => endpoint.id}
            rowHref={endpointPath}
            loading={query.isPending}
            empty={{
              icon: Webhook,
              title: t('webhooks.emptyTitle'),
              description: t('webhooks.emptyLead'),
              action: add,
            }}
          />
        )}
      </Section>

      {instance && <WebhookSettingsSection />}

      {writable && (
        <WebhookEndpointSheet
          key={`new-${sheet === 'new'}`}
          open={sheet === 'new' && !created}
          onOpenChange={(open) => !open && void navigate(routePath('webhooks'))}
          onCreated={setCreated}
        />
      )}
      <WebhookSecretDialog
        endpoint={created}
        onDone={() => {
          const id = created?.id;
          setCreated(undefined);
          void navigate(id ? routePath('webhookEndpoint', { id }) : routePath('webhooks'));
        }}
      />
    </Page>
  );
}

function endpointPath(endpoint: WebhookEndpoint): string {
  return routePath('webhookEndpoint', { id: endpoint.id });
}
