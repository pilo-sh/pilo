import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { useIdentitySettings } from './identity.queries';

// The instance's sign-up mode at a glance: open (every new account gets access) or a waiting list
// (an admin lets people in). It links to the setting that changes it. Nothing until it is read.
export function SignUpModeLink() {
  const { t } = useI18n();
  const settings = useIdentitySettings();
  if (!settings.data) return null;
  const open = settings.data.signUpAccess === 'GRANTED';
  return (
    <Link
      to={routePath('signInSettings')}
      title={t('signUpMode.hint')}
      aria-label={`${t(open ? 'signUpMode.open' : 'signUpMode.waitlist')} · ${t('signUpMode.hint')}`}
      className="focus-ring rounded-full"
    >
      <StatusBadge tone={open ? 'success' : 'warning'}>
        {t(open ? 'signUpMode.open' : 'signUpMode.waitlist')}
      </StatusBadge>
    </Link>
  );
}
