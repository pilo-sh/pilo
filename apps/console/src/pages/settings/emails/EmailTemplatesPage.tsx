import { Link } from 'react-router';
import { DataTable } from '@/components/patterns/DataTable';
import { Page, Section } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { EmailTabs } from './EmailTabs';
import { EMAIL_TEMPLATE_GROUPS } from './emails.constants';
import { useEmailTemplates } from './emails.queries';
import { languageName, sortLocales, templateHref as href } from './emails.rules';
import type { EmailTemplate, EmailTemplateRow } from './emails.types';

// The emails Platform sends, by area: per language, whether the instance customized it or the
// built-in text applies. Another language shows once one email is written in it. A row opens the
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

  const columns: DataColumn<EmailTemplateRow>[] = [
    {
      id: 'email',
      header: t('emailTemplates.columns.email'),
      cell: (row) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link to={href(row)} className="font-medium hover:underline">
            {t(`emailTemplates.types.${row.type}.name`)}
          </Link>
          <span className="text-xs whitespace-normal text-muted-foreground">
            {t(`emailTemplates.types.${row.type}.lead`)}
          </span>
        </div>
      ),
    },
    ...locales.map((code): DataColumn<EmailTemplateRow> => ({
      id: code,
      className: 'w-36',
      header: (
        <abbr title={languageName(code, locale)} className="uppercase no-underline">
          {code}
        </abbr>
      ),
      cell: (row) => {
        const customized = row.locales[code];
        if (customized)
          return <StatusBadge tone="info">{t('emailTemplates.customized')}</StatusBadge>;
        if (customized === false) {
          return <span className="text-muted-foreground">{t('emailTemplates.builtIn')}</span>;
        }
        return (
          <span className="text-muted-foreground">
            <span aria-hidden="true">—</span>
            <span className="sr-only">{t('emailTemplates.missing')}</span>
          </span>
        );
      },
    })),
  ];

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">{t('emailTemplates.lead')}</p>
      {groups.length === 0 ? (
        <DataTable
          columns={columns}
          rows={[]}
          rowKey={(row) => row.type}
          empty={{
            title: t('emailTemplates.emptyTitle'),
            description: t('emailTemplates.emptyLead'),
          }}
        />
      ) : (
        groups.map((group) => (
          <Section key={group.id} title={t(`emailTemplates.groups.${group.id}`)}>
            <DataTable
              columns={columns}
              rows={group.rows}
              rowKey={(row) => row.type}
              rowHref={href}
              empty={{ title: t('emailTemplates.emptyTitle') }}
            />
          </Section>
        ))
      )}
      <p className="text-xs text-muted-foreground">{t('emailTemplates.note')}</p>
    </div>
  );
}
