import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { Plus, X } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
import {
  METADATA_KEY_MAX_LENGTH,
  METADATA_MAX_PAIRS,
  METADATA_VALUE_MAX_LENGTH,
} from './catalog.constants';
import type { Metadata, MetadataRow } from './catalog.types';

// A product's or a price's metadata as rows to edit: a key and a value each, under their heading.
// A row the console or the API refused is marked (`metadata-<i>`, or all of them for `metadata`).
export function MetadataFields({
  rows,
  onChange,
  refused,
  lead,
}: {
  rows: readonly MetadataRow[];
  onChange: (rows: MetadataRow[]) => void;
  refused: readonly string[];
  lead: string;
}) {
  const { t } = useI18n();
  const all = refused.includes('metadata');
  const update = (index: number, row: MetadataRow) =>
    onChange(rows.map((one, at) => (at === index ? row : one)));
  return (
    <fieldset className="flex flex-col gap-3 border-t border-border pt-5">
      <div className="flex flex-col gap-0.5">
        <legend className="text-sm font-semibold">
          {t('metadata.title')}
          <span className="font-normal text-foreground-secondary">{t('metadata.optional')}</span>
        </legend>
        <p className="text-xs text-foreground-secondary">{lead}</p>
      </div>
      {rows.length > 0 && (
        <div className="flex flex-col gap-2">
          {rows.map((row, index) => {
            const invalid = all || refused.includes(`metadata-${index}`) || undefined;
            return (
              <div
                key={index}
                role="group"
                aria-label={t('metadata.row', { number: index + 1 })}
                className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2"
              >
                <Input
                  value={row.key}
                  onChange={(event) => update(index, { ...row, key: event.target.value })}
                  maxLength={METADATA_KEY_MAX_LENGTH}
                  className="font-mono"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t('metadata.keyPlaceholder')}
                  aria-label={t('metadata.key')}
                  aria-invalid={invalid}
                />
                <Input
                  value={row.value}
                  onChange={(event) => update(index, { ...row, value: event.target.value })}
                  maxLength={METADATA_VALUE_MAX_LENGTH}
                  autoComplete="off"
                  placeholder={t('metadata.valuePlaceholder')}
                  aria-label={t('metadata.value')}
                  aria-invalid={invalid}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('metadata.remove', { number: index + 1 })}
                  onClick={() => onChange(rows.filter((_, at) => at !== index))}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            );
          })}
          <p className="text-xs text-foreground-secondary">{t('metadata.keyHint')}</p>
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={rows.length >= METADATA_MAX_PAIRS}
        onClick={() => onChange([...rows, { key: '', value: '' }])}
      >
        <Plus aria-hidden="true" />
        {t('metadata.add')}
      </Button>
    </fieldset>
  );
}

// Metadata to read: each key in code type and its value, in key order; a dash when there is none.
export function MetadataList({ metadata }: { metadata: Metadata | undefined }) {
  const { t } = useI18n();
  const entries = Object.entries(metadata ?? {}).toSorted(([a], [b]) => a.localeCompare(b));
  if (!entries.length) {
    return <span className="text-foreground-secondary">{t('metadata.none')}</span>;
  }
  return (
    <dl className="flex min-w-0 flex-col gap-1">
      {entries.map(([key, value]) => (
        <div key={key} className="flex min-w-0 flex-col">
          <dt className="font-mono text-xs text-foreground-secondary">{key}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
