import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { Section } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { GROWTH_CODE_MAX_LENGTH, GROWTH_CODE_PATTERN } from './growth.constants';
import { growthCode } from './growth.rules';
import type { CodeListText, GrowthCode } from './growth.types';

// A whitelist of codes a public form offers (early access profiles, contact topics): added in a
// sheet, removed after a confirmation; both apply at once. Removing one keeps it on what already
// used it.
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
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const open = () => {
    add.reset();
    setAdding(true);
  };
  const addButton = (
    <Button type="button" variant="outline" size="sm" onClick={open}>
      <Plus aria-hidden="true" />
      {text.add}
    </Button>
  );

  return (
    <Section
      title={text.title}
      description={text.description}
      actions={can && list.data?.length ? addButton : undefined}
    >
      {list.isError ? (
        <ErrorAlert error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <DataTable<GrowthCode>
          columns={[
            {
              id: 'code',
              header: t('growthLists.code'),
              cell: (row) => <span className="font-mono text-sm">{row.code}</span>,
            },
            {
              id: 'added',
              header: t('growthLists.added'),
              className: 'w-40 text-muted-foreground',
              cell: (row) => formatDate(locale, row.createdAt),
            },
            ...(can
              ? [
                  {
                    id: 'remove',
                    header: <span className="sr-only">{t('codeWhitelist.remove')}</span>,
                    className: 'w-24 text-right',
                    cell: (row: GrowthCode) => (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={t('codeWhitelist.removeLabel', { code: row.code })}
                        onClick={() => {
                          remove.reset();
                          setRemoving(row.code);
                        }}
                      >
                        {t('codeWhitelist.remove')}
                      </Button>
                    ),
                  },
                ]
              : []),
          ]}
          rows={list.data}
          rowKey={(row) => row.code}
          empty={{ title: text.empty, ...(can ? { action: addButton } : {}) }}
        />
      )}
      <p className="text-xs text-muted-foreground">{text.hint}</p>
      {adding && <AddCodeSheet id={id} text={text} add={add} onClose={() => setAdding(false)} />}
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
    </Section>
  );
}

// A new code, typed in any case and sent in capitals.
function AddCodeSheet({
  id,
  text,
  add,
  onClose,
}: {
  id: string;
  text: CodeListText;
  add: UseMutationResult<GrowthCode, Error, string>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [typed, setTyped] = useState('');
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    const code = growthCode(typed);
    const refused = !GROWTH_CODE_PATTERN.test(code);
    setInvalid(refused);
    if (!refused) add.mutate(code, { onSuccess: onClose });
  };
  const field = `${id}-new`;
  return (
    <FormSheet
      open
      onOpenChange={(value) => !value && onClose()}
      title={text.newTitle}
      description={text.description}
      submitLabel={text.add}
      pending={add.isPending}
      error={add.error}
      onSubmit={submit}
    >
      <FormRow
        id={field}
        label={t('growthLists.code')}
        description={text.hint}
        error={invalid ? t('codeWhitelist.invalid') : undefined}
      >
        <Input
          id={field}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className="font-mono uppercase placeholder:normal-case"
          placeholder={text.placeholder}
          maxLength={GROWTH_CODE_MAX_LENGTH}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid || add.isError || undefined}
        />
      </FormRow>
    </FormSheet>
  );
}
