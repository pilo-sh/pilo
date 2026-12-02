import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shadcnstack/react/components/dropdown-menu';
import { CircleAlert, Ellipsis, KeyRound, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DetailsList } from '@/components/patterns/DetailsList';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page, Section } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import type { DetailItem } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { WebhookDeliveriesSection } from './WebhookDeliveriesSection';
import { WebhookDeliverySheet } from './WebhookDeliverySheet';
import { WebhookEndpointSheet } from './WebhookEndpointSheet';
import { WebhookSecretDialog } from './WebhookSecretDialog';
import { WebhookStatusBadge } from './WebhookStatusBadge';
import {
  useDeleteWebhookEndpoint,
  useRotateWebhookSecret,
  useUpdateWebhookEndpoint,
  useWebhookEndpoint,
} from './webhooks.queries';
import { endpointState, eventKey } from './webhooks.rules';
import type { WebhookEndpoint, WebhookEndpointWithSecret } from './webhooks.types';

// One endpoint: its URL and state, the events it receives, its deliveries, its signing secret, and
// its details on the right. Owners and admins change, turn off, rotate and delete it; the "edit"
// route opens the sheet over the page, a delivery's route opens that delivery. An unknown endpoint
// goes back to the list.
export function WebhookEndpointPage({ sheet }: { sheet?: 'edit' }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { id = '', delivery } = useParams();
  const endpoint = useWebhookEndpoint(id);
  const missing =
    endpoint.error instanceof ApiError && endpoint.error.code === 'WEBHOOK_ENDPOINT_NOT_FOUND';

  useEffect(() => {
    if (missing) void navigate(routePath('webhooks'), { replace: true });
  }, [missing, navigate]);

  if (!endpoint.data) {
    return (
      <Page
        title={t('webhooks.title')}
        back={{ to: routePath('webhooks'), label: t('webhooks.title') }}
      >
        <QueryState query={endpoint}>{() => null}</QueryState>
      </Page>
    );
  }
  return <EndpointView endpoint={endpoint.data} sheet={sheet} delivery={delivery} />;
}

function EndpointView({
  endpoint,
  sheet,
  delivery,
}: {
  endpoint: WebhookEndpoint;
  sheet?: 'edit';
  // The delivery whose sheet is open.
  delivery?: string;
}) {
  const { t, te, locale } = useI18n();
  const navigate = useNavigate();
  const writable = useCan('write');
  const update = useUpdateWebhookEndpoint(endpoint.id);
  const rotate = useRotateWebhookSecret(endpoint.id);
  const remove = useDeleteWebhookEndpoint(endpoint.id);
  const [confirming, setConfirming] = useState<'rotate' | 'delete'>();
  const [rotated, setRotated] = useState<WebhookEndpointWithSecret>();
  const state = endpointState(endpoint);
  const pagePath = routePath('webhookEndpoint', { id: endpoint.id });

  if (sheet === 'edit' && !writable) return <Navigate to={pagePath} replace />;

  const setEnabled = (enabled: boolean) => update.mutate({ enabled });
  const closeConfirm = (open: boolean) => {
    if (open) return;
    setConfirming(undefined);
    rotate.reset();
    remove.reset();
  };

  const details: DetailItem[] = [
    {
      id: 'id',
      label: t('webhooks.details.id'),
      value: <span className="font-mono text-[13px]">{endpoint.id}</span>,
      copy: endpoint.id,
    },
    {
      id: 'url',
      label: t('webhooks.details.url'),
      value: <span className="font-mono text-[13px]">{endpoint.url}</span>,
      copy: endpoint.url,
    },
    {
      id: 'status',
      label: t('webhooks.details.status'),
      value: <WebhookStatusBadge endpoint={endpoint} />,
    },
    ...(endpoint.failingSince
      ? [
          {
            id: 'failingSince',
            label: t('webhooks.details.failingSince'),
            value: (
              <span className="tabular-nums">{formatDateTime(locale, endpoint.failingSince)}</span>
            ),
          },
        ]
      : []),
    {
      id: 'created',
      label: t('webhooks.details.created'),
      value: <span className="tabular-nums">{formatDateTime(locale, endpoint.createdAt)}</span>,
    },
    {
      id: 'updated',
      label: t('webhooks.details.updated'),
      value: <span className="tabular-nums">{formatDateTime(locale, endpoint.updatedAt)}</span>,
    },
  ];

  return (
    <Page
      title={
        <span className="block font-mono text-xl leading-7 font-semibold tracking-normal break-all sm:text-[22px]">
          {endpoint.url}
        </span>
      }
      badges={<WebhookStatusBadge endpoint={endpoint} />}
      description={endpoint.description ?? undefined}
      back={{ to: routePath('webhooks'), label: t('webhooks.title') }}
      actions={
        writable && (
          <>
            <Button variant="outline" asChild>
              <Link to={routePath('webhookEdit', { id: endpoint.id })}>
                <Pencil aria-hidden="true" />
                {t('webhooks.endpoint.edit')}
              </Link>
            </Button>
            <Button
              variant="outline"
              disabled={update.isPending}
              onClick={() => setEnabled(!endpoint.enabled)}
            >
              {t(endpoint.enabled ? 'webhooks.endpoint.disable' : 'webhooks.endpoint.enable')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label={t('webhooks.endpoint.more')}>
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setConfirming('rotate')}>
                  {t('webhooks.endpoint.rotate')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirming('delete')}>
                  {t('webhooks.endpoint.delete')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )
      }
    >
      {update.error ? <ErrorAlert error={update.error} /> : null}
      {state === 'failing' && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle className="line-clamp-none">{t('webhooks.endpoint.failingTitle')}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2.5">
            {t('webhooks.endpoint.failingLead')}
            {writable && (
              <Button
                size="sm"
                variant="outline"
                disabled={update.isPending}
                onClick={() => setEnabled(true)}
              >
                {t('webhooks.endpoint.enable')}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_272px]">
        <div className="flex min-w-0 flex-col gap-9">
          <Section
            title={t('webhooks.endpoint.events')}
            description={t('webhooks.endpoint.eventsLead', endpoint.eventTypes.length)}
          >
            <ul className="flex flex-col divide-y divide-border">
              {endpoint.eventTypes.map((type) => (
                <li
                  key={type}
                  className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:gap-6"
                >
                  <span className="shrink-0 font-mono text-[13px] sm:w-56">{type}</span>
                  {te(`webhooks.eventHints.${eventKey(type)}`) && (
                    <span className="text-[13px] text-foreground-secondary">
                      {t(`webhooks.eventHints.${eventKey(type)}`)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Section>

          <WebhookDeliveriesSection endpoint={endpoint} />

          <Section
            title={t('webhooks.endpoint.secret')}
            actions={
              writable && (
                <Button variant="outline" size="sm" onClick={() => setConfirming('rotate')}>
                  <KeyRound aria-hidden="true" />
                  {t('webhooks.endpoint.rotate')}
                </Button>
              )
            }
          >
            <p className="max-w-2xl text-sm text-pretty text-foreground-secondary">
              {t('webhooks.endpoint.secretLead')}
            </p>
            <code className="w-fit rounded-control border border-border bg-muted px-3 py-1.5 font-mono text-[13px] text-foreground-secondary">
              whsec_••••••••••••••••
            </code>
          </Section>
        </div>
        <aside className="lg:sticky lg:top-6">
          <DetailsList title={t('webhooks.details.title')} items={details} />
        </aside>
      </div>

      {writable && (
        <WebhookEndpointSheet
          key={`edit-${sheet === 'edit'}-${endpoint.updatedAt}`}
          endpoint={endpoint}
          open={sheet === 'edit'}
          onOpenChange={(open) => !open && void navigate(pagePath)}
          onSaved={() => void navigate(pagePath)}
        />
      )}

      <WebhookDeliverySheet
        endpoint={endpoint}
        deliveryId={delivery}
        onClose={() => void navigate(pagePath)}
      />

      <ConfirmDialog
        open={confirming === 'rotate'}
        onOpenChange={closeConfirm}
        title={t('webhooks.rotate.title')}
        description={t('webhooks.rotate.lead')}
        confirmLabel={t('webhooks.rotate.submit')}
        pending={rotate.isPending}
        error={rotate.error}
        onConfirm={() =>
          rotate.mutate(undefined, {
            onSuccess: (answer) => {
              setConfirming(undefined);
              setRotated(answer);
            },
          })
        }
      />
      <WebhookSecretDialog endpoint={rotated} rotated onDone={() => setRotated(undefined)} />

      <ConfirmDialog
        open={confirming === 'delete'}
        onOpenChange={closeConfirm}
        title={t('webhooks.delete.title')}
        description={t('webhooks.delete.lead', { url: endpoint.url })}
        confirmLabel={t('webhooks.delete.submit')}
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => void navigate(routePath('webhooks'), { replace: true }),
          })
        }
      />
    </Page>
  );
}
