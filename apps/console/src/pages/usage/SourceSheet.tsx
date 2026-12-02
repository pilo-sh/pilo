import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { Switch } from '@shadcnstack/react/components/switch';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { Trans, useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { SourceKeyChip } from './SourceKeyChip';
import {
  SOURCE_KEY_MAX_LENGTH,
  SOURCE_NAME_MAX_LENGTH,
  USAGE_REPORT_SCOPE,
} from './usage.constants';
import { useCreateSource, useLinkKey, useUnlinkKey, useUpdateSource } from './usage.queries';
import { linkableKeys, sourceKeys, sourceProblems } from './usage.rules';
import type { InstanceApiKey, SourceEditInput, SourceKey, UsageSource } from './usage.types';

// A source in a sheet over the sources. A new one: its key (fixed) and name. An existing one: its
// name and whether it is active (saved together), and the API keys it reports with: linking or
// withdrawing a key applies at once. Only active keys allowed to report usage, and not reporting
// for another source, can be linked.
export function SourceSheet({
  source,
  sources,
  apiKeys,
  onClose,
}: {
  source?: UsageSource;
  sources: readonly UsageSource[];
  apiKeys: readonly InstanceApiKey[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const create = useCreateSource();
  const update = useUpdateSource();
  const link = useLinkKey();
  const unlink = useUnlinkKey();
  const [key, setKey] = useState('');
  const [name, setName] = useState(source?.displayName ?? '');
  const [active, setActive] = useState(source?.active ?? true);
  const [chosen, setChosen] = useState('');
  const [withdrawing, setWithdrawing] = useState<SourceKey>();
  const [refused, setRefused] = useState<string[]>([]);
  const mutation = source ? update : create;
  const error = mutation.error;
  const serverRefused =
    error instanceof ApiError && error.code === 'USAGE_SOURCE_KEY_TAKEN'
      ? ['key']
      : invalidFields(error);
  const marked = new Set([...refused, ...serverRefused]);

  const linked = source ? sourceKeys(source.credentials, apiKeys) : [];
  const choices = linkableKeys(apiKeys, new Set(sources.flatMap((one) => one.credentials)));
  const keyError = link.error ?? (withdrawing ? undefined : unlink.error);

  const submit = () => {
    const problems = sourceProblems({ key, name }, !source);
    setRefused(problems);
    if (problems.length) return;
    if (source) {
      const input: SourceEditInput = {};
      if (name.trim() !== source.displayName) input.displayName = name.trim();
      if (active !== source.active) input.active = active;
      if (!Object.keys(input).length) {
        onClose();
        return;
      }
      update.mutate({ key: source.key, input }, { onSuccess: onClose });
    } else {
      create.mutate({ key: key.trim(), displayName: name.trim() }, { onSuccess: onClose });
    }
  };

  const linkChosen = () => {
    if (!source || !chosen) return;
    unlink.reset();
    link.mutate({ key: source.key, apiKeyId: chosen }, { onSuccess: () => setChosen('') });
  };

  const withdraw = () => {
    if (!source || !withdrawing) return;
    link.reset();
    unlink.mutate(
      { key: source.key, apiKeyId: withdrawing.id },
      { onSuccess: () => setWithdrawing(undefined) },
    );
  };

  const keyName = (item: SourceKey) => item.key?.name ?? t('sources.keys.unknown');

  return (
    <FormSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={source ? source.displayName : t('sourceSheet.newTitle')}
      description={
        source ? t('sourceSheet.editLead', { key: source.key }) : t('sourceSheet.newLead')
      }
      submitLabel={t(source ? 'sourceSheet.save' : 'sourceSheet.create')}
      pending={mutation.isPending}
      error={error}
      onSubmit={submit}
    >
      {!source && (
        <FormRow
          id="source-key"
          label={t('sourceSheet.key')}
          description={t('sourceSheet.keyHint')}
          error={marked.has('key') ? t('usageForms.sourceKey') : undefined}
        >
          <Input
            id="source-key"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            className="font-mono"
            maxLength={SOURCE_KEY_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            placeholder="app"
            aria-invalid={marked.has('key') || undefined}
          />
        </FormRow>
      )}
      <FormRow
        id="source-name"
        label={t('sourceSheet.name')}
        error={marked.has('displayName') ? t('usageForms.sourceName') : undefined}
      >
        <Input
          id="source-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={SOURCE_NAME_MAX_LENGTH}
          autoComplete="off"
          placeholder={t('sourceSheet.namePlaceholder')}
          aria-invalid={marked.has('displayName') || undefined}
        />
      </FormRow>
      {source && (
        <div className="flex items-start gap-3">
          <Switch
            checked={active}
            onCheckedChange={setActive}
            aria-labelledby="source-active"
            aria-describedby="source-active-hint"
          />
          <div className="flex flex-col gap-0.5">
            <p id="source-active" className="text-sm font-medium">
              {t('sourceSheet.active')}
            </p>
            <p id="source-active-hint" className="text-xs text-foreground-secondary">
              {t('sourceSheet.activeHint')}
            </p>
          </div>
        </div>
      )}

      {source && (
        <section
          aria-labelledby="source-keys"
          className="flex flex-col gap-3 border-t border-border pt-4"
        >
          <div className="flex flex-col gap-0.5">
            <h3 id="source-keys" className="text-sm font-semibold">
              {t('sourceSheet.keys.title')}
            </h3>
            <p className="text-xs text-foreground-secondary">
              {t('sourceSheet.keys.lead', { scope: USAGE_REPORT_SCOPE })}
            </p>
          </div>
          {keyError ? <ErrorAlert error={keyError} /> : null}
          {linked.length ? (
            <ul className="flex flex-col gap-2">
              {linked.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2">
                  <SourceKeyChip item={item} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={link.isPending || unlink.isPending}
                    aria-label={t('sourceSheet.keys.withdrawNamed', { name: keyName(item) })}
                    onClick={() => {
                      unlink.reset();
                      setWithdrawing(item);
                    }}
                  >
                    {t('sourceSheet.keys.withdraw')}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-foreground-secondary">{t('sources.keys.none')}</p>
          )}
          {choices.length ? (
            <div className="flex items-center gap-2">
              <NativeSelect
                className="min-w-0 flex-1 [&>select]:w-full"
                value={chosen}
                onChange={(event) => setChosen(event.target.value)}
                aria-label={t('sourceSheet.keys.choose')}
              >
                <NativeSelectOption value="" disabled>
                  {t('sourceSheet.keys.choose')}
                </NativeSelectOption>
                {choices.map((choice) => (
                  <NativeSelectOption key={choice.id} value={choice.id}>
                    {choice.name} · {choice.prefix}…
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <Button
                type="button"
                variant="outline"
                disabled={!chosen || link.isPending || unlink.isPending}
                onClick={linkChosen}
              >
                {link.isPending ? t('patterns.saving') : t('sourceSheet.keys.link')}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-foreground-secondary">
              {t('sourceSheet.keys.noneToLink', { scope: USAGE_REPORT_SCOPE })}{' '}
              <Link
                to={routePath('apiKeys')}
                className="font-medium text-foreground underline underline-offset-2"
              >
                {t('sourceSheet.keys.apiKeys')}
              </Link>
            </p>
          )}
        </section>
      )}

      {source && (
        <ConfirmDialog
          open={withdrawing !== undefined}
          onOpenChange={(open) => !open && setWithdrawing(undefined)}
          title={t('usageForms.withdraw.title', {
            name: withdrawing ? keyName(withdrawing) : '',
          })}
          description={
            <Trans
              k="usageForms.withdraw.description"
              values={{ source: <strong>{source.displayName}</strong> }}
            />
          }
          confirmLabel={t('sourceSheet.keys.withdraw')}
          destructive
          pending={unlink.isPending}
          error={withdrawing ? unlink.error : undefined}
          onConfirm={withdraw}
        />
      )}
    </FormSheet>
  );
}
