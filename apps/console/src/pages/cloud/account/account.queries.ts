import { useMutation, useQuery } from '@tanstack/react-query';
import { leaveConsole } from '@/app/routes';
import {
  PlatformError,
  cancelEmailChange,
  changePassword,
  deleteAccount,
  disableTwoFactor,
  enableTwoFactor,
  renewRecoveryCodes,
  setUpTwoFactor,
  linkIdentity,
  listSignInMethods,
  unlinkIdentity,
  sendEmailChangeCode,
  startEmailChange,
  updateAccount,
  verifyEmailChange,
} from '@/platform/platform';
import type {
  PlatformAccount,
  PlatformDeletionInput,
  PlatformEmailChangeInput,
  PlatformOAuthProvider,
  PlatformPasswordInput,
  PlatformSecondFactor,
} from '@/platform/platform.types';
import { queryClient } from '@/lib/query-client.constants';
import { usePlatformUrl } from '@/mode/mode';
import { failureReason } from '@/platform/platform';
import { rememberPlatformAccount, signOut } from '@/session/session';
import { SESSION_QUERY_KEY } from '@/session/session.constants';
import { SIGN_IN_METHODS_QUERY_KEY } from '../cloud.constants';

// The developer's own account, on the platform (docs/CONSOLE_PLATFORM.md → The developer's
// account). What an answer says of the account replaces what the console knew of it.

function platformOf(base: string | null): string {
  if (!base) throw new PlatformError({ reason: 'unavailable' });
  return base;
}

export function useUpdateAccount() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: { firstName: string }) => updateAccount(platformOf(base), input),
    onSuccess: (account) => {
      rememberPlatformAccount(account);
      // The platform passes the name on to the instance: the avatar reads it from there.
      void queryClient.refetchQueries({ queryKey: SESSION_QUERY_KEY });
    },
  });
}

export function useChangeAccountPassword() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: PlatformPasswordInput) => changePassword(platformOf(base), input),
  });
}

// Answers the seconds before another code may be asked; the account now waits for the address.
export function useStartEmailChange(account: PlatformAccount) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: PlatformEmailChangeInput) => startEmailChange(platformOf(base), input),
    onSuccess: (_seconds, input) =>
      rememberPlatformAccount({ ...account, pendingEmail: input.email }),
  });
}

// Another account took the address meanwhile: the platform dropped the change, and so does the
// console, saying why (`onTaken`).
function droppedWhenTaken(account: PlatformAccount, onTaken: () => void) {
  return (error: unknown) => {
    if (failureReason(error) !== 'email_taken') return;
    rememberPlatformAccount({ ...account, pendingEmail: null });
    onTaken();
  };
}

export function useSendEmailChangeCode(account: PlatformAccount, onTaken: () => void) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: () => sendEmailChangeCode(platformOf(base)),
    onError: droppedWhenTaken(account, onTaken),
  });
}

export function useVerifyEmailChange(account: PlatformAccount, onTaken: () => void) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (code: string) => verifyEmailChange(platformOf(base), code),
    onSuccess: rememberPlatformAccount,
    onError: droppedWhenTaken(account, onTaken),
  });
}

export function useCancelEmailChange(account: PlatformAccount) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: () => cancelEmailChange(platformOf(base)),
    onSuccess: () => rememberPlatformAccount({ ...account, pendingEmail: null }),
  });
}

// The platform closes its session with the account; the console then signs out of the instance
// too and lands on the sign-in page.
export function useDeleteAccount() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: PlatformDeletionInput) => deleteAccount(platformOf(base), input),
    onSuccess: () => signOut(),
  });
}

// The developer's providers and whether they have a password, read again on each visit: a link
// comes back by reloading the page.
export function useSignInMethods() {
  const base = usePlatformUrl();
  return useQuery({
    queryKey: SIGN_IN_METHODS_QUERY_KEY,
    queryFn: () => listSignInMethods(platformOf(base)),
    enabled: Boolean(base),
    retry: false,
  });
}

// Sends the browser to the provider, by way of the platform, to link it; it returns to
// `returnTo`.
export function useLinkIdentity() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (input: {
      provider: PlatformOAuthProvider;
      password?: string;
      returnTo: string;
    }) => {
      const { provider, ...body } = input;
      leaveConsole(await linkIdentity(platformOf(base), provider, body));
    },
  });
}

export function useUnlinkIdentity() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: { provider: PlatformOAuthProvider; password?: string }) =>
      unlinkIdentity(platformOf(base), input.provider, { password: input.password }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: SIGN_IN_METHODS_QUERY_KEY }),
  });
}

// Two-factor (docs/CONSOLE_PLATFORM.md → Two-factor). Turning it on or off ends the developer's
// other sessions, keeps this one, and the account then says so.

// The secret for an authenticator app, once the password is confirmed.
export function useSetUpTwoFactor() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (password: string) => setUpTwoFactor(platformOf(base), password),
  });
}

// Turns it on with the app's first code: answers the recovery codes, shown once.
export function useEnableTwoFactor(account: PlatformAccount) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (code: string) => enableTwoFactor(platformOf(base), code),
    onSuccess: () => rememberPlatformAccount({ ...account, twoFactor: true }),
  });
}

// New recovery codes: the old ones stop working.
export function useRenewRecoveryCodes() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (password: string) => renewRecoveryCodes(platformOf(base), password),
  });
}

export function useDisableTwoFactor(account: PlatformAccount) {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (input: { password: string } & PlatformSecondFactor) =>
      disableTwoFactor(platformOf(base), input),
    onSuccess: () => rememberPlatformAccount({ ...account, twoFactor: false }),
  });
}
