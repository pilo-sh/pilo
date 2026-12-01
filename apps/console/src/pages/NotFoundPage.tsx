import { Button } from '@shadcnstack/react/components/button';
import { Link } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import { Page } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <Page
      title={t('patterns.notFound.title')}
      description={t('patterns.notFound.description')}
      actions={
        <Button asChild variant="outline">
          <Link to={ROUTES.overview}>{t('nav.entries.overview')}</Link>
        </Button>
      }
    />
  );
}
