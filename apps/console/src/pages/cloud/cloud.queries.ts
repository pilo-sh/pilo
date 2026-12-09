import { useMutation } from '@tanstack/react-query';
import { loadConsole } from '@/app/routes';
import {
  PlatformError,
  createApplication,
  sendSignUpCode,
  signIn,
  signUp,
  verifySignUp,
} from '@/platform/platform';
import type {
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
