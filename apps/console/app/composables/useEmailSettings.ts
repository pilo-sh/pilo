import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, EmailSettingsInput, InstanceEmailSettings } from '~/console.types';

// The instance's SMTP settings (libs/domains/notifications, email-admin.controller.ts): read by
// every role, changed and tested by owners and admins. Undefined until read; the password is
// never read back, only whether one is stored.
export function useEmailSettings() {
  const settings = useState<InstanceEmailSettings | undefined>('email-settings', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<ApiOutcome<InstanceEmailSettings>> {
    const answer = await call<InstanceEmailSettings>('GET', ADMIN_API.emailSettings);
    if (answer.ok) {
      settings.value = answer.data;
    }
    return answer;
  }

  async function save(input: EmailSettingsInput): Promise<ApiOutcome<InstanceEmailSettings>> {
    const answer = await call<InstanceEmailSettings>('PUT', ADMIN_API.emailSettings, input);
    if (answer.ok) {
      settings.value = answer.data;
    }
    return answer;
  }

  // Sent at once with the stored settings: accepted by the server means sent, not delivered.
  function sendTest(to: string): Promise<ApiOutcome<void>> {
    return call<void>('POST', ADMIN_API.emailTest, { to });
  }

  return { settings, refresh, save, sendTest };
}
