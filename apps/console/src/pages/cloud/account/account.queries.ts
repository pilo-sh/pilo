import { useMutation } from '@tanstack/react-query';
import {
  PlatformError,
  cancelEmailChange,
  changePassword,
  deleteAccount,
  sendEmailChangeCode,
  startEmailChange,
  updateAccount,
  verifyEmailChange,
} from '@/platform/platform';
import type {
  PlatformAccount,
  PlatformDeletionInput,
  PlatformEmailChangeInput,
  PlatformPasswordInput,
} from '@/platform/platform.types';
import { usePlatformUrl } from '@/mode/mode';
import { rememberPlatformAccount, signOut } from '@/session/session';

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
    onSuccess: rememberPlatformAccount,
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

export function useSendEmailChangeCode() {
  const base = usePlatformUrl();
  return useMutation({ mutationFn: () => sendEmailChangeCode(platformOf(base)) });
}

export function useVerifyEmailChange() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: (code: string) => verifyEmailChange(platformOf(base), code),
    onSuccess: rememberPlatformAccount,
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
