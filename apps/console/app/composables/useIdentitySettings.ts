import { ADMIN_API } from '~/console.constants';
import type {
  ApiOutcome,
  IdentitySettings,
  OAuthProvider,
  OAuthProviderInput,
  SignUpAccess,
} from '~/console.types';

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

  // Adds or changes a provider under its id; the list follows.
  async function configure(
    id: string,
    input: OAuthProviderInput,
  ): Promise<ApiOutcome<OAuthProvider>> {
    const answer = await call<OAuthProvider>(
      'PUT',
      `${ADMIN_API.oauthProviders}/${encodeURIComponent(id)}`,
      input,
    );
    if (answer.ok) {
      const others = (providers.value ?? []).filter((one) => one.provider !== id);
      providers.value = [...others, answer.data];
    }
    return answer;
  }

  // Removes a provider: people can no longer sign in with it; accounts keep their link.
  async function remove(id: string): Promise<ApiOutcome<undefined>> {
    const answer = await call<undefined>(
      'DELETE',
      `${ADMIN_API.oauthProviders}/${encodeURIComponent(id)}`,
    );
    if (answer.ok || answer.code === 'OAUTH_PROVIDER_NOT_CONFIGURED') {
      providers.value = (providers.value ?? []).filter((one) => one.provider !== id);
    }
    return answer;
  }

  return { settings, providers, refresh, save, configure, remove };
}
