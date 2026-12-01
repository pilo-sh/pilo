import { useI18n } from '@/i18n/i18n';
import { Page } from './Page';

// A page whose screen is still being rebuilt: its title only. Removed once every route has its page.
export function NotBuilt({ titleKey }: { titleKey: string }) {
  const { t } = useI18n();
  return <Page title={t(titleKey)} />;
}
