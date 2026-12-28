import { Suspense } from 'react';
import type { ReactNode } from 'react';
import type { RouteObject } from 'react-router';
import { lazyPage } from '@/app/lazy';
import { ROUTES } from '@/app/routes.constants';
import { PageFallback } from '@/components/patterns/PageFallback';

// Loaded on their first visit, and never by a self-hosted console.
const CloudSignInPage = lazyPage(() => import('./CloudSignInPage'), 'CloudSignInPage');
const SignUpPage = lazyPage(() => import('./SignUpPage'), 'SignUpPage');
const VerifyPage = lazyPage(() => import('./VerifyPage'), 'VerifyPage');
const ForgotPasswordPage = lazyPage(() => import('./ForgotPasswordPage'), 'ForgotPasswordPage');
const ResetPasswordPage = lazyPage(() => import('./ResetPasswordPage'), 'ResetPasswordPage');
const OAuthCallbackPage = lazyPage(() => import('./OAuthCallbackPage'), 'OAuthCallbackPage');
const TwoFactorSignInPage = lazyPage(() => import('./TwoFactorSignInPage'), 'TwoFactorSignInPage');
const InvitationPage = lazyPage(() => import('./InvitationPage'), 'InvitationPage');
const NewApplicationPage = lazyPage(() => import('./NewApplicationPage'), 'NewApplicationPage');
const LeaveForConsole = lazyPage(() => import('./NewApplicationPage'), 'LeaveForConsole');

// These pages sit outside the signed-in shell, which waits for the others.
function page(element: ReactNode): ReactNode {
  return <Suspense fallback={<PageFallback />}>{element}</Suspense>;
}

// Cloud mode's pages without a session on the instance (ADR-022 § 3): the developer's sign-in in
// place of the admins', their sign-up and its email code, and creating an application. Without a
// platform (CONSOLE_PLATFORM_URL) none of them is a route.
export const cloudRoutes: RouteObject[] = [
  { path: ROUTES.signIn, element: page(<CloudSignInPage />) },
  { path: ROUTES.signUp, element: page(<SignUpPage />) },
  { path: ROUTES.signUpVerify, element: page(<VerifyPage />) },
  { path: ROUTES.passwordForgot, element: page(<ForgotPasswordPage />) },
  { path: ROUTES.passwordReset, element: page(<ResetPasswordPage />) },
  { path: ROUTES.oauthCallback, element: page(<OAuthCallbackPage />) },
  { path: ROUTES.twoFactorSignIn, element: page(<TwoFactorSignInPage />) },
  { path: ROUTES.invitation, element: page(<InvitationPage />) },
  { path: ROUTES.newApplication, element: page(<NewApplicationPage />) },
];

// Signed in to the instance, a developer opens only "new application", a password reset and an
// invitation outside an application. Signed in, the second factor's page is a sign-in page like the others:
// the console opens an application.
export const newApplicationRoutes: RouteObject[] = [
  { path: ROUTES.newApplication, element: page(<NewApplicationPage />) },
  { path: ROUTES.passwordForgot, element: page(<ForgotPasswordPage />) },
  { path: ROUTES.passwordReset, element: page(<ResetPasswordPage />) },
  { path: ROUTES.invitation, element: page(<InvitationPage />) },
  { path: '*', element: page(<LeaveForConsole />) },
];
