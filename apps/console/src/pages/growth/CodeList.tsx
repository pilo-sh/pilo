import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { errorKey } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import {
  CODE_LIST_SKELETON_ROWS,
  GROWTH_CODE_MAX_LENGTH,
  GROWTH_CODE_PATTERN,
} from './growth.constants';
import { growthCode } from './growth.rules';
import type { CodeListText, GrowthCode } from './growth.types';

// A whitelist of codes a public form offers (early access profiles, contact topics), in a card:
// the codes, then a field that adds one; removing one asks first. Both apply at once, and
// removing one keeps it on what already used it.
export function CodeList({
  id,
  text,
  list,
  add,
  remove,
}: {
  id: string;
  text: CodeListText;
  list: UseQueryResult<GrowthCode[]>;
  add: UseMutationResult<GrowthCode, Error, string>;
  remove: UseMutationResult<undefined, Error, string>;
}) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const [removing, setRemoving] = useState<string>();

  return (
    <SettingsCard title={text.title} description={text.description}>
      {list.isError ? (
        <ErrorAlert error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <ul className="divide-y divide-border border-y border-border">
          {Array.from({ length: CODE_LIST_SKELETON_ROWS }, (_, index) => (
            <li key={index} className="flex min-h-11 items-center justify-between gap-3">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-24" />
            </li>
          ))}
        </ul>
      ) : list.data.length === 0 ? (
        <p className="border-y border-border py-3 text-sm text-foreground-secondary">
          {text.empty}
        </p>
      ) : (
        // A plain list between hairlines: the card is already the box.
        <ul className="divide-y divide-border border-y border-border">
          {list.data.map((row) => (
            <li key={row.code} className="flex min-h-11 items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1">
                <code className="inline-flex max-w-full rounded-md border border-border bg-muted px-1.5 py-px font-mono text-xs [overflow-wrap:anywhere] text-foreground">
                  {row.code}
                </code>
              </span>
              <span className="hidden shrink-0 text-[13px] text-foreground-secondary tabular-nums sm:inline">
                {t('growthLists.addedOn', { date: formatDate(locale, row.createdAt) })}
              </span>
              {can && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-mr-2 text-foreground-secondary hover:text-destructive"
                  aria-label={t('codeWhitelist.removeLabel', { code: row.code })}
                  onClick={() => {
                    remove.reset();
                    setRemoving(row.code);
                  }}
                >
                  {t('codeWhitelist.remove')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {can && list.data && <AddCode id={id} text={text} add={add} />}
      <p className="text-[13px] text-foreground-secondary">{text.hint}</p>
      <ConfirmDialog
        open={removing !== undefined}
        onOpenChange={(value) => !value && setRemoving(undefined)}
        title={removing ? text.removeTitle(removing) : ''}
        description={
          removing ? text.removeDescription(removing, (list.data?.length ?? 0) <= 1) : ''
        }
        confirmLabel={t('codeWhitelist.remove')}
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() =>
          removing && remove.mutate(removing, { onSuccess: () => setRemoving(undefined) })
        }
      />
    </SettingsCard>
  );
}

// A new code, typed in any case and sent in capitals; the field empties once it is added.
function AddCode({
  id,
  text,
  add,
}: {
  id: string;
  text: CodeListText;
  add: UseMutationResult<GrowthCode, Error, string>;
}) {
  const { t } = useI18n();
  const [typed, setTyped] = useState('');
  const [invalid, setInvalid] = useState(false);
  const field = `${id}-new`;
  const message = invalid
    ? t('codeWhitelist.invalid')
    : add.isError
      ? t(errorKey(add.error))
      : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (add.isPending) return;
    const code = growthCode(typed);
    const refused = !GROWTH_CODE_PATTERN.test(code);
    setInvalid(refused);
    if (refused) return;
    add.mutate(code, { onSuccess: () => setTyped('') });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <Input
          id={field}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setInvalid(false);
            add.reset();
          }}
          className="min-w-0 flex-1 font-mono text-xs uppercase placeholder:normal-case"
          placeholder={text.placeholder}
          maxLength={GROWTH_CODE_MAX_LENGTH}
          autoComplete="off"
          spellCheck={false}
          aria-label={text.add}
          aria-describedby={message ? `${field}-error` : undefined}
          aria-invalid={message ? true : undefined}
        />
        <Button type="submit" variant="outline" disabled={add.isPending || !typed.trim()}>
          {add.isPending ? t('patterns.saving') : t('codeWhitelist.add')}
        </Button>
      </div>
      {message && (
        <p id={`${field}-error`} className="text-xs text-destructive" role="alert">
          {message}
        </p>
      )}
    </form>
  );
}
