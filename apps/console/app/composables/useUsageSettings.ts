import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, UsageSettings, UsageSettingsInput } from '~/console.types';

// How credits are named and spent (libs/domains/usage, usage-admin.controller.ts): read by every
// role; owners and admins change them.
export function useUsageSettings() {
  const settings = useState<UsageSettings | undefined>('usage-settings', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const answer = await call<UsageSettings>('GET', ADMIN_API.usageSettings);
    if (answer.ok) {
      settings.value = answer.data;
    }
  }

  async function save(input: UsageSettingsInput): Promise<ApiOutcome<UsageSettings>> {
    const answer = await call<UsageSettings>('PUT', ADMIN_API.usageSettings, input);
    if (answer.ok) {
      settings.value = answer.data;
    }
    return answer;
  }

  return { settings, refresh, save };
}
