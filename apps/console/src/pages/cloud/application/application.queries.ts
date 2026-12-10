import { useMutation } from '@tanstack/react-query';
import { loadConsole } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import { queryClient } from '@/lib/query-client.constants';
import { usePlatformUrl } from '@/mode/mode';
import { PlatformError, deleteApplication, listApplications } from '@/platform/platform';
import { ME_QUERY_KEY } from '@/session/session.constants';

// The application's own settings, on the platform (docs/CONSOLE_PLATFORM.md → Applications).

function platformOf(base: string | null): string {
  if (!base) throw new PlatformError({ reason: 'unavailable' });
  return base;
}

// Deletes an application the developer owns. The instance's list of their applications is read
// again: the switcher no longer offers it.
export function useDeleteApplication() {
  const base = usePlatformUrl();
  return useMutation({
    mutationFn: async (input: { slug: string; confirmation: string }) => {
      await deleteApplication(platformOf(base), input.slug, input.confirmation);
      return input.slug;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }),
  });
}

// After the open application is deleted, the console opens another one the developer still has,
// or creating one when none is left.
export async function leaveDeletedApplication(base: string | null, deleted: string): Promise<void> {
  let next: string | undefined;
  try {
    next = (await listApplications(platformOf(base))).find((one) => one.slug !== deleted)?.slug;
  } catch {
    next = undefined;
  }
  loadConsole(next ? `/${next}/` : ROUTES.newApplication);
}
