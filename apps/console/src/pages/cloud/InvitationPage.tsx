import { Button } from '@pilo/ui/components/button';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { loadConsole, routePath } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import { PageFallback } from '@/components/patterns/PageFallback';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { AuthLayout } from '@/pages/auth/AuthLayout';
import { failureReason } from '@/platform/platform';
import { signOut, usePlatformAccount } from '@/session/session';
import { tokenFromHash } from './cloud.rules';
import { PlatformFailureAlert } from './PlatformFailureAlert';
import { forgetInvitation, keepInvitation, pendingInvitation } from './workspace/pendingInvitation';
import { useAnswerInvitation, useInspectInvitation } from './workspace/workspace.queries';

// The page an invitation email links to: the token after the `#`, read once and taken out of the
// address, kept in this tab until it is answered. Signed out, the reader signs in or signs up
// first and comes back here; signed in with the invited address, one click joins the workspace
// and opens it. Nothing is accepted without that click.
export function InvitationPage() {
  const { t, locale } = useI18n();
  const [token] = useState(() => tokenFromHash(window.location.hash) || pendingInvitation());
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if (hash) window.history.replaceState(window.history.state, '', `${pathname}${search}`);
    if (token) keepInvitation(token);
  }, [token]);
  const invitation = useInspectInvitation(token);
  const account = usePlatformAccount();
  const answer = useAnswerInvitation();
  const [declined, setDeclined] = useState(false);
  const [leaving, setLeaving] = useState(false);

  if ((token && invitation.isPending) || account.isPending) return <PageFallback />;

  const reason = invitation.error ?? answer.error;
  const expired = !token || (reason ? failureReason(reason) === 'invitation_expired' : false);
  if (expired || declined) {
    if (expired) forgetInvitation();
    return (
      <AuthLayout
        title={t(declined ? 'cloud.invitation.declinedTitle' : 'cloud.invitation.invalidTitle')}
        lead={t(declined ? 'cloud.invitation.declinedLead' : 'cloud.invitation.invalidLead')}
      >
        <Button className="w-full" onClick={() => loadConsole(ROUTES.overview)}>
          {t('cloud.invitation.toConsole')}
        </Button>
      </AuthLayout>
    );
  }
  if (!invitation.data) {
    return (
      <AuthLayout title={t('cloud.invitation.title')} lead={t('cloud.invitation.leadPlain')}>
        <PlatformFailureAlert error={invitation.error} />
      </AuthLayout>
    );
  }

  const { workspaceName, role, email, expiresAt, accountExists } = invitation.data;
  const me = account.data;
  const lead = t('cloud.invitation.lead', {
    name: workspaceName,
    role: t(`cloud.workspace.roles.${role}`),
  });
  const footer = t('cloud.invitation.expires', { email, date: formatDate(locale, expiresAt) });

  // Signed out: the sign-in or the sign-up brings the reader back here.
  if (!me) {
    return (
      <AuthLayout title={t('cloud.invitation.title')} lead={lead} footer={footer}>
        <p className="text-sm text-foreground-secondary">
          {t(accountExists ? 'cloud.invitation.signInFirst' : 'cloud.invitation.signUpFirst', {
            email,
          })}
        </p>
        <Button asChild className="w-full">
          <Link to={routePath(accountExists ? 'signIn' : 'signUp')}>
            {t(accountExists ? 'cloud.invitation.signIn' : 'cloud.invitation.signUp')}
          </Link>
        </Button>
      </AuthLayout>
    );
  }

  // Signed in with another address: the invitation is not theirs to answer.
  if (me.email.toLowerCase() !== email.toLowerCase()) {
    return (
      <AuthLayout title={t('cloud.invitation.title')} lead={lead} footer={footer}>
        <p role="status" className="text-sm text-foreground-secondary">
          {t('cloud.invitation.otherAccount', { email, current: me.email })}
        </p>
        <Button
          className="w-full"
          disabled={leaving}
          onClick={() => {
            setLeaving(true);
            void signOut().finally(() => setLeaving(false));
          }}
        >
          {t('cloud.invitation.switchAccount')}
        </Button>
      </AuthLayout>
    );
  }

  const busy = answer.isPending || (answer.isSuccess && !declined);
  return (
    <AuthLayout title={t('cloud.invitation.title')} lead={lead} footer={footer}>
      <PlatformFailureAlert error={answer.error} />
      <Button
        className="w-full"
        disabled={busy}
        onClick={() => answer.mutate({ token, accept: true })}
      >
        {t('cloud.invitation.accept', { name: workspaceName })}
      </Button>
      <Button
        variant="outline"
        className="w-full"
        disabled={busy}
        onClick={() =>
          answer.mutate({ token, accept: false }, { onSuccess: () => setDeclined(true) })
        }
      >
        {t('cloud.invitation.decline')}
      </Button>
    </AuthLayout>
  );
}
