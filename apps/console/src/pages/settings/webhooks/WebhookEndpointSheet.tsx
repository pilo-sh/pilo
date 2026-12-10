import { Button } from '@shadcnstack/react/components/button';
import { Checkbox } from '@shadcnstack/react/components/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@shadcnstack/react/components/collapsible';
import { Input } from '@shadcnstack/react/components/input';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { Textarea } from '@shadcnstack/react/components/textarea';
import { ChevronRight, Webhook } from 'lucide-react';
import { useState } from 'react';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import {
  EMPTY_WEBHOOK_FORM,
  WEBHOOK_DESCRIPTION_MAX_LENGTH,
  WEBHOOK_URL_MAX_LENGTH,
} from './webhooks.constants';
import {
  useCreateWebhookEndpoint,
  useUpdateWebhookEndpoint,
  useWebhookEventTypes,
  useWebhookSettings,
} from './webhooks.queries';
import {
  eventKey,
  groupEventTypes,
  invalidRequest,
  refusesField,
  urlProblem,
} from './webhooks.rules';
import type {
  WebhookEndpoint,
  WebhookEndpointForm,
  WebhookEndpointWithSecret,
  WebhookUrlProblem,
} from './webhooks.types';

// Adding an endpoint, or changing one: its URL, a description, and the event types it receives,
// by family. A new endpoint goes to the page, which shows its signing secret once.
export function WebhookEndpointSheet({
  endpoint,
  open,
  onOpenChange,
  onCreated,
  onSaved,
}: {
  // The endpoint changed; none to add one.
  endpoint?: WebhookEndpoint;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (created: WebhookEndpointWithSecret) => void;
  onSaved?: () => void;
}) {
  const { t, te } = useI18n();
  const eventTypes = useWebhookEventTypes();
  const settings = useWebhookSettings();
  const create = useCreateWebhookEndpoint();
  const update = useUpdateWebhookEndpoint(endpoint?.id ?? '');
  const mutation = endpoint ? update : create;
  const [form, setForm] = useState<WebhookEndpointForm>(() =>
    endpoint
      ? {
          url: endpoint.url,
          description: endpoint.description ?? '',
          eventTypes: endpoint.eventTypes,
        }
      : EMPTY_WEBHOOK_FORM,
  );
  const [refusal, setRefusal] = useState<unknown>();
  // The event families unfolded.
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const [problem, setProblem] = useState<WebhookUrlProblem | null>(null);
  const error = refusal ?? mutation.error;
  // The API refused the address (HTTPS, credentials, a private host): said under the field.
  const apiUrlRefused =
    !refusal && mutation.error instanceof ApiError && mutation.error.code === 'WEBHOOK_URL_REFUSED';
  const urlRefused = problem !== null || refusesField(error, 'url') || apiUrlRefused;
  const eventsRefused = refusesField(error, 'eventTypes');
  const descriptionRefused = refusesField(error, 'description');
  const set = (patch: Partial<WebhookEndpointForm>) =>
    setForm((current) => ({ ...current, ...patch }));
  const allowPrivate = settings.data?.allowPrivateAddresses ?? false;

  const toggle = (types: readonly string[], checked: boolean) =>
    set({
      eventTypes: checked
        ? [...new Set([...form.eventTypes, ...types])]
        : form.eventTypes.filter((type) => !types.includes(type)),
    });

  const submit = () => {
    const url = form.url.trim();
    const found = url ? urlProblem(url, allowPrivate) : null;
    const missing = [...(url ? [] : ['url']), ...(form.eventTypes.length ? [] : ['eventTypes'])];
    setProblem(found);
    if (found || missing.length) {
      setRefusal(missing.length ? invalidRequest(missing) : undefined);
      return;
    }
    setRefusal(undefined);
    // In the API's order, whatever the order they were ticked in.
    const ordered = (eventTypes.data ?? []).filter((type) => form.eventTypes.includes(type));
    const input = {
      url,
      description: form.description.trim() || null,
      eventTypes: ordered.length ? ordered : form.eventTypes,
    };
    if (endpoint) {
      update.mutate(input, { onSuccess: () => onSaved?.() });
    } else {
      create.mutate(input, {
        onSuccess: (created) => {
          setForm(EMPTY_WEBHOOK_FORM);
          onCreated?.(created);
        },
      });
    }
  };

  // The API's other refusals, worded in the sheet's alert; the console's own under their field.
  const alert = refusal || apiUrlRefused ? undefined : mutation.error;

  return (
    <FormSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t(endpoint ? 'webhooks.sheet.editTitle' : 'webhooks.sheet.newTitle')}
      description={t('webhooks.sheet.lead')}
      submitLabel={t(endpoint ? 'webhooks.sheet.save' : 'webhooks.sheet.submit')}
      pending={mutation.isPending}
      error={alert}
      onSubmit={submit}
      wide
      icon={
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-foreground-secondary">
          <Webhook className="size-4" aria-hidden="true" />
        </span>
      }
    >
      <FormRow
        id="webhook-url"
        label={t('webhooks.sheet.url')}
        description={t(allowPrivate ? 'webhooks.sheet.urlHintPrivate' : 'webhooks.sheet.urlHint')}
        error={
          problem
            ? t(`webhooks.sheet.urlProblems.${problem}`)
            : refusesField(refusal, 'url')
              ? t('webhooks.sheet.urlRequired')
              : apiUrlRefused
                ? t('errors.webhookUrlRefused')
                : undefined
        }
      >
        <Input
          id="webhook-url"
          type="url"
          inputMode="url"
          value={form.url}
          onChange={(event) => {
            set({ url: event.target.value });
            setProblem(null);
            if (apiUrlRefused) mutation.reset();
          }}
          placeholder="https://api.example.com/webhooks"
          maxLength={WEBHOOK_URL_MAX_LENGTH}
          className="font-mono text-xs"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          aria-invalid={urlRefused || undefined}
        />
      </FormRow>

      <FormRow
        id="webhook-description"
        label={
          <>
            {t('webhooks.sheet.description')}
            <span className="font-normal text-foreground-secondary">
              {t('webhooks.sheet.optional')}
            </span>
          </>
        }
        description={t('webhooks.sheet.descriptionHint')}
      >
        <Textarea
          id="webhook-description"
          value={form.description}
          onChange={(event) => set({ description: event.target.value })}
          maxLength={WEBHOOK_DESCRIPTION_MAX_LENGTH}
          rows={2}
          aria-invalid={descriptionRefused || undefined}
        />
      </FormRow>

      <fieldset className="flex flex-col gap-3" aria-invalid={eventsRefused || undefined}>
        <legend className="mb-1 flex w-full items-baseline justify-between gap-3 text-sm font-medium">
          {t('webhooks.sheet.events')}
          <span className="text-xs font-normal text-foreground-secondary tabular-nums">
            {t('webhooks.sheet.selected', form.eventTypes.length)}
          </span>
        </legend>
        <p className="-mt-1 text-sm text-foreground-secondary">{t('webhooks.sheet.eventsHint')}</p>
        {eventTypes.isPending ? (
          <Skeleton className="h-48 w-full" />
        ) : eventTypes.isError ? (
          <ErrorAlert error={eventTypes.error} onRetry={() => void eventTypes.refetch()} />
        ) : (
          <div className="flex flex-col divide-y divide-border rounded-card border border-border">
            {groupEventTypes(eventTypes.data).map((group) => {
              const chosen = group.types.filter((type) => form.eventTypes.includes(type)).length;
              const all = chosen === group.types.length;
              const labelId = `webhook-family-${group.id}`;
              // Every family shows folded, with what is chosen in it: none hides below the fold.
              return (
                <Collapsible
                  key={group.id}
                  open={openGroups.includes(group.id)}
                  onOpenChange={(unfolded) =>
                    setOpenGroups((list) =>
                      unfolded ? [...list, group.id] : list.filter((one) => one !== group.id),
                    )
                  }
                  role="group"
                  aria-labelledby={labelId}
                  className="flex flex-col gap-2.5 px-3.5 py-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <CollapsibleTrigger className="focus-ring group flex min-w-0 flex-1 items-center gap-1.5 rounded-control text-left">
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90"
                        aria-hidden="true"
                      />
                      <span id={labelId} className="font-mono text-xs font-medium">
                        {group.id}.*
                      </span>
                      <span className="text-xs text-foreground-secondary tabular-nums">
                        {t('webhooks.sheet.groupCount', {
                          selected: chosen,
                          total: group.types.length,
                        })}
                      </span>
                    </CollapsibleTrigger>
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      className="h-auto shrink-0 p-0 text-xs"
                      onClick={() => toggle(group.types, !all)}
                    >
                      {t(all ? 'webhooks.sheet.clearGroup' : 'webhooks.sheet.selectGroup')}
                      <span className="sr-only"> ({group.id})</span>
                    </Button>
                  </div>
                  <CollapsibleContent className="flex flex-col gap-2.5 pb-1 pl-5.5">
                    {group.types.map((type) => {
                      const id = `webhook-event-${eventKey(type)}`;
                      return (
                        <div key={type} className="flex items-start gap-2.5">
                          <Checkbox
                            id={id}
                            className="mt-0.5"
                            checked={form.eventTypes.includes(type)}
                            onCheckedChange={(checked) => toggle([type], checked)}
                            aria-describedby={`${id}-hint`}
                            aria-invalid={eventsRefused || undefined}
                          />
                          <label
                            htmlFor={id}
                            className="flex min-w-0 cursor-pointer flex-col gap-0.5"
                          >
                            <span className="font-mono text-xs">{type}</span>
                            {te(`webhooks.eventHints.${eventKey(type)}`) && (
                              <span id={`${id}-hint`} className="text-xs text-foreground-secondary">
                                {t(`webhooks.eventHints.${eventKey(type)}`)}
                              </span>
                            )}
                          </label>
                        </div>
                      );
                    })}
                  </CollapsibleContent>
                </Collapsible>
              );
            })}
          </div>
        )}
        {eventsRefused && (
          <p role="alert" className="text-sm text-destructive">
            {t('webhooks.sheet.eventsRequired')}
          </p>
        )}
      </fieldset>
    </FormSheet>
  );
}
