import { routePath } from '@/app/routes';
import { PageTabs } from '@/components/patterns/PageTabs';
import { useI18n } from '@/i18n/i18n';
import { EMAIL_TABS } from './emails.constants';

// The emails page's tabs: how they are sent, then what they say.
export function EmailTabs() {
  const { t } = useI18n();
  return (
    <PageTabs
      label={t('emails.title')}
      tabs={EMAIL_TABS.map((tab) => ({ to: routePath(tab.route), label: t(tab.labelKey) }))}
    />
  );
}
