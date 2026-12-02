import { CopyButton } from '@shadcnstack/react/components/copy-button';
import { useI18n } from '@/i18n/i18n';
import type { DetailItem } from './patterns.types';

// A detail page's right column (Details, Insights): a title, then each label over its value,
// ids with a copy button.
export function DetailsList({ title, items }: { title: string; items: readonly DetailItem[] }) {
  const { t } = useI18n();
  return (
    <section className="flex flex-col gap-3">
      <h2 className="border-b border-border pb-2.5 text-base font-semibold">{title}</h2>
      <dl className="flex flex-col gap-4">
        {items.map((item) => (
          <div key={item.id} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-medium text-foreground-secondary">{item.label}</dt>
            <dd className="flex min-w-0 items-center gap-1 text-sm text-foreground">
              {/* A copyable value is an id: one line, cut with an ellipsis, the full value on hover and in the copy. */}
              <span
                className={item.copy ? 'min-w-0 truncate' : 'min-w-0 break-words'}
                title={item.copy}
              >
                {item.value}
              </span>
              {item.copy && (
                <CopyButton
                  value={item.copy}
                  label={t('patterns.copy')}
                  copiedLabel={t('patterns.copied')}
                  variant="ghost"
                  size="xs"
                  // Icon only on screen (shadcnstack has no icon size for it); the words stay
                  // for screen readers.
                  className="shrink-0 px-1 [&>span]:sr-only"
                />
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
