import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, IdentitySettings, OAuthProvider, SignUpAccess } from '~/console.types';

// The instance's sign-in settings and providers (libs/domains/identity, identity-admin.controller.ts):
// read by every role, changed by owners and admins. Undefined until read.
export function useIdentitySettings() {
  const settings = useState<IdentitySettings | undefined>('identity-settings', () => undefined);
  const providers = useState<OAuthProvider[] | undefined>('oauth-providers', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const [read, listed] = await Promise.all([
      call<IdentitySettings>('GET', ADMIN_API.identitySettings),
      call<{ items: OAuthProvider[] }>('GET', ADMIN_API.oauthProviders),
    ]);
    if (read.ok) {
      settings.value = read.data;
    }
    if (listed.ok) {
      providers.value = listed.data.items;
    }
  }

  // The reset page is omitted to keep it, null to turn « Forgot password » off.
  async function save(input: {
    signUpAccess: SignUpAccess;
    passwordResetUrlTemplate?: string | null;
  }): Promise<ApiOutcome<IdentitySettings>> {
    const answer = await call<IdentitySettings>('PUT', ADMIN_API.identitySettings, input);
    if (answer.ok) {
      settings.value = answer.data;
    }
    return answer;
  }

  return { settings, providers, refresh, save };
}
