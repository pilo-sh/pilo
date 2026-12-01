import type { ReactNode } from 'react';
import { Page } from '@/components/patterns/Page';
import { PageTabs } from '@/components/patterns/PageTabs';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { PAYMENT_TABS, WEBHOOK_EVENTS_PAGE } from './payments.constants';
import { useWebhookEvents } from './payments.queries';

// The payments pages: one title, the tabs (Webhooks with how many recent events failed), then
// the tab's content.
export function PaymentsLayout({
  actions,
  children,
}: {
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const failed = useWebhookEvents('FAILED').data?.length ?? 0;
  const tabs = PAYMENT_TABS.map((tab) => ({
    to: routePath(tab.route),
    label:
      tab.id === 'webhooks' && failed > 0
        ? `${t(`payments.tabs.${tab.id}`)} · ${failed >= WEBHOOK_EVENTS_PAGE ? `${failed}+` : failed}`
        : t(`payments.tabs.${tab.id}`),
  }));
  return (
    <Page
      width="narrow"
      title={t('payments.title')}
      description={t('payments.lead')}
      actions={actions}
    >
      <PageTabs tabs={tabs} label={t('payments.title')} />
      {children}
    </Page>
  );
}
