import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, EarlyAccessProfile, EarlyAccessSettings } from '~/console.types';

// The early access form's settings (libs/domains/early-access, early-access-admin.controller.ts):
// the profiles a visitor picks from, and the referral link template. Read by every role; owners
// and admins change them.
export function useEarlyAccess() {
  const profiles = ref<EarlyAccessProfile[]>();
  const settings = ref<EarlyAccessSettings>();
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const [list, read] = await Promise.all([
      call<{ items: EarlyAccessProfile[] }>('GET', ADMIN_API.earlyAccessProfiles),
      call<EarlyAccessSettings>('GET', ADMIN_API.earlyAccessSettings),
    ]);
    if (list.ok) {
      profiles.value = list.data.items;
    }
    if (read.ok) {
      settings.value = read.data;
    }
  }

  async function addProfile(code: string): Promise<ApiOutcome<EarlyAccessProfile>> {
    const answer = await call<EarlyAccessProfile>('POST', ADMIN_API.earlyAccessProfiles, { code });
    if (answer.ok) {
      // In the API's order: by code.
      profiles.value = [...(profiles.value ?? []), answer.data].toSorted((a, b) =>
        a.code < b.code ? -1 : 1,
      );
    }
    return answer;
  }

  async function removeProfile(code: string): Promise<ApiOutcome<unknown>> {
    const answer = await call(
      'DELETE',
      `${ADMIN_API.earlyAccessProfiles}/${encodeURIComponent(code)}`,
    );
    if (answer.ok) {
      profiles.value = profiles.value?.filter((profile) => profile.code !== code);
    }
    return answer;
  }

  async function saveSettings(
    referralUrlTemplate: string | null,
  ): Promise<ApiOutcome<EarlyAccessSettings>> {
    const answer = await call<EarlyAccessSettings>('PUT', ADMIN_API.earlyAccessSettings, {
      referralUrlTemplate,
    });
    if (answer.ok) {
      settings.value = answer.data;
    }
    return answer;
  }

  return { profiles, settings, refresh, addProfile, removeProfile, saveSettings };
}
