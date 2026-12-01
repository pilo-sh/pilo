import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { DataTable } from '@/components/patterns/DataTable';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { EmailTabs } from './EmailTabs';
import { EMAIL_TEMPLATE_GROUPS } from './emails.constants';
import { useEmailTemplates } from './emails.queries';
import { languageName, sortLocales, templateHref as href } from './emails.rules';
import type { EmailTemplate, EmailTemplateRow } from './emails.types';

// The emails Platform sends, grouped by area, each with when it is sent: per language, whether the
// instance customized it or the built-in text applies. Another language shows once one email is written in it. A row opens the
// editor in the console's language when the email has it.
export function EmailTemplatesPage() {
  const { t } = useI18n();
  const query = useEmailTemplates();
  return (
    <Page title={t('emails.title')} description={t('emails.lead')}>
      <EmailTabs />
      <QueryState query={query}>
        {(templates) => <TemplateGroups templates={templates} />}
      </QueryState>
    </Page>
  );
}

function TemplateGroups({ templates }: { templates: readonly EmailTemplate[] }) {
  const { t, locale } = useI18n();
  const locales = sortLocales(templates.map((template) => template.locale));
  const groups = EMAIL_TEMPLATE_GROUPS.map((group) => ({
    id: group.id,
    rows: group.types.flatMap((type): EmailTemplateRow[] => {
      const own = templates.filter((template) => template.type === type);
      const opened = own.find((template) => template.locale === locale) ?? own[0];
      if (!opened) return [];
      return [
        {
          type,
          locale: opened.locale,
          locales: Object.fromEntries(
            locales.map((code) => [code, own.find((one) => one.locale === code)?.customized]),
          ),
        },
      ];
    }),
  })).filter((group) => group.rows.length > 0);

  return (
    <div className="flex max-w-240 flex-col gap-5">
      <p className="text-sm text-muted-foreground">{t('emailTemplates.lead')}</p>
      {groups.length === 0 ? (
        <DataTable
          columns={[]}
          rows={[]}
          rowKey={(row: EmailTemplateRow) => row.type}
          empty={{
            title: t('emailTemplates.emptyTitle'),
            description: t('emailTemplates.emptyLead'),
          }}
        />
      ) : (
        groups.map((group) => (
          <section
            key={group.id}
            aria-labelledby={`email-group-${group.id}`}
            className="flex flex-col gap-2"
          >
            <h2
              id={`email-group-${group.id}`}
              className="text-xs font-medium text-muted-foreground"
            >
              {t(`emailTemplates.groups.${group.id}`)}
            </h2>
            <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
              {group.rows.map((row) => (
                <li key={row.type}>
                  <TemplateRowLink row={row} locales={locales} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <p className="text-xs text-muted-foreground">{t('emailTemplates.note')}</p>
    </div>
  );
}

// One email: what it is and when it is sent, then its state in each language. The whole row opens
// the editor.
function TemplateRowLink({ row, locales }: { row: EmailTemplateRow; locales: readonly string[] }) {
  const { t, locale } = useI18n();
  return (
    <Link
      to={href(row)}
      className="group flex flex-col gap-3 px-4 py-3 focus-ring hover:bg-muted/50 sm:flex-row sm:items-center sm:gap-4"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{t(`emailTemplates.types.${row.type}.name`)}</span>
        <span className="text-xs text-muted-foreground">
          {t(`emailTemplates.types.${row.type}.lead`)}
        </span>
      </div>
      <dl className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        {locales.map((code) => {
          const customized = row.locales[code];
          return (
            <div key={code} className="flex w-32 items-center gap-1.5">
              <dt>
                <abbr
                  title={languageName(code, locale)}
                  className="font-mono text-xs text-muted-foreground uppercase no-underline"
                >
                  {code}
                </abbr>
              </dt>
              <dd className="text-xs text-muted-foreground">
                {customized ? (
                  <StatusBadge tone="info">{t('emailTemplates.customized')}</StatusBadge>
                ) : customized === false ? (
                  t('emailTemplates.builtIn')
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{t('emailTemplates.missing')}</span>
                  </>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <ChevronRight
        aria-hidden="true"
        className="hidden size-4 shrink-0 text-muted-foreground group-hover:text-foreground sm:block"
      />
    </Link>
  );
}
