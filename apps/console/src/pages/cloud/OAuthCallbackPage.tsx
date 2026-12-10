import { useState } from 'react';
import { Navigate } from 'react-router';
import { routePath } from '@/app/routes';
import { PageFallback } from '@/components/patterns/PageFallback';
import { usePlatformAccount, useSession } from '@/session/session';
import { oauthErrorFrom } from './cloud.rules';
import type { OAuthSignInState } from './cloud.types';

// Where the platform returns after a GitHub or Google sign-in. Its session is open, so the
// console's first load already exchanged it for the instance's: signed in, the console opens an
// application; signed in to the platform only, the developer creates one. A failure (`?error=`)
// goes back to the sign-in, which says why; the address keeps no trace of it.
export function OAuthCallbackPage() {
  const [failure] = useState(() => oauthErrorFrom(window.location.search));
  const session = useSession();
  const account = usePlatformAccount().data;

  if (failure) {
    const state: OAuthSignInState = { oauthError: failure };
    return <Navigate to={routePath('signIn')} state={state} replace />;
  }
  if (session.isPending || session.data) return <PageFallback />;
  if (account) return <Navigate to={routePath('newApplication')} replace />;
  // Back without a session and without a reason: the sign-in, saying it did not work.
  const state: OAuthSignInState = { oauthError: 'failed' };
  return <Navigate to={routePath('signIn')} state={state} replace />;
}
