import { useMutation, useQuery } from '@tanstack/react-query';
import { leaveConsole, loadConsole } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import {
  PlatformError,
  completePasswordReset,
  failureReason,
  pendingTwoFactor,
  signInWithSecondFactor,
  createApplication,
  inspectPasswordReset,
  listOAuthProviders,
  startOAuth,
  requestPasswordReset,
  sendSignUpCode,
  signIn,
  signUp,
  verifySignUp,
} from '@/platform/platform';
import type {
  PlatformAccount,
  PlatformOAuthProvider,
  PlatformSecondFactor,
  PlatformApplicationInput,
  PlatformCreatedApplication,
  PlatformSignInInput,
  PlatformSignUpInput,
} from '@/platform/platform.types';
import { usePlatformUrl } from '@/mode/mode';
import { enterWithPlatform, openInstanceSession } from '@/session/session';

// The cloud pages' calls to the platform (docs/CONSOLE_PLATFORM.md). Nothing is kept of what a
// form sends: a password goes to the platform and nowhere else.

// The platform's address: these pages exist only in cloud mode.
function platformOf(base: string | null): string {
  if (!base) throw new PlatformError({ reason: 'unavailable' });
  return base;
}

// Signs in to the platform, then to the instance. Answers whether the instance's session opened:
// false for a developer without an application yet.
export function useCloudSignIn() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (input: PlatformSignInInput) => {
      const platform = platformOf(base);
      return enterWithPlatform(platform, await signIn(platform, input));
    },
  });
}

export function useCloudSignUp() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: PlatformSignUpInput) => signUp(platformOf(base), input),
  });
}

// Answers the seconds before another code may be asked.
export function useSendSignUpCode() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (email: string) => sendSignUpCode(platformOf(base), email),
  });
}

// Confirms the address: the platform opens its session. Answers whether the instance's opened
// too, as a sign-in does.
export function useVerifySignUp() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (input: { email: string; code: string }) => {
      const platform = platformOf(base);
      return enterWithPlatform(platform, await verifySignUp(platform, input));
    },
  });
}

export function useCreateApplication() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: PlatformApplicationInput) => createApplication(platformOf(base), input),
  });
}

// Opens an application the developer just created: the instance now knows them, so the platform
// answers a one-time token, exchanged for the instance's session; the console is then loaded
// again under the application's slug.
export function useOpenCreatedApplication() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (application: PlatformCreatedApplication) => {
      await openInstanceSession(platformOf(base));
      loadConsole(`/${application.slug}/`);
    },
  });
}

// A forgotten password (docs/CONSOLE_PLATFORM.md → Forgotten password). Answers the seconds
// before another link may be asked.
export function useRequestPasswordReset() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (email: string) => requestPasswordReset(platformOf(base), email),
  });
}

// Whether the emailed link is still good, read once per token: a token is used once.
export function useInspectPasswordReset(token: string) {
  const base = usePlatformUrl();
  return useQuery({
    queryKey: ['password-reset', token],
    queryFn: () => inspectPasswordReset(platformOf(base), token),
    enabled: token !== '',
    retry: false,
    staleTime: Infinity,
  });
}

// Sets the new password. The platform opens its session; the console is then loaded again, and
// opens the developer's applications as after a sign-in. An account with a second factor goes on
// to give it.
export function useCompletePasswordReset() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (input: { token: string; newPassword: string }) => {
      try {
        await completePasswordReset(platformOf(base), input);
      } catch (error) {
        // The password is changed; the account's second factor opens the session.
        if (failureReason(error) !== 'two_factor_required') throw error;
        loadConsole(ROUTES.twoFactorSignIn);
        return;
      }
      loadConsole(ROUTES.overview);
    },
  });
}

// The providers to offer: none while unknown or when the platform cannot say.
export function useOAuthProviders() {
  const base = usePlatformUrl();
  return useQuery({
    queryKey: ['oauth-providers'],
    queryFn: () => listOAuthProviders(platformOf(base)),
    enabled: Boolean(base),
    retry: false,
    staleTime: Infinity,
  });
}

// Sends the browser to the provider, by way of the platform.
export function useStartOAuth() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (provider: PlatformOAuthProvider) => {
      leaveConsole(await startOAuth(platformOf(base), provider));
    },
  });
}

// Until when a sign-in waits for its second factor, read once: two_factor_expired when none does.
export function usePendingTwoFactor() {
  const base = usePlatformUrl();
  return useQuery({
    queryKey: ['two-factor-pending'],
    queryFn: () => pendingTwoFactor(platformOf(base)),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
}

// The second factor: the platform opens its session, and answers the recovery codes left.
export function useTwoFactorSignIn() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (factor: PlatformSecondFactor) => signInWithSecondFactor(platformOf(base), factor),
  });
}

// Then the instance, as after a sign-in: false for a developer without an application yet.
export function useEnterWithPlatform() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (account: PlatformAccount) => enterWithPlatform(platformOf(base), account),
  });
}
