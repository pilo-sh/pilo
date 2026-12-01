import {
  ADMIN_API,
  API_BASE_URL,
  CONSOLE_ROUTES,
  CSRF_HEADER,
  SAFE_METHODS,
} from '~/console.constants';
import type { ApiOutcome, ConsoleSession } from '~/console.types';

// The console's session (ADR-015 § 4): the cookie is HttpOnly, so the console only knows whom it
// belongs to by asking the API. Undefined until asked, null when signed out.
export function useAdminSession() {
  const session = useState<ConsoleSession | null | undefined>('admin-session', () => undefined);

  async function load(): Promise<ConsoleSession | null> {
    const answer = await call<ConsoleSession>('GET', ADMIN_API.session);
    session.value = answer.ok ? answer.data : null;
    return session.value;
  }

  // A call to the API on the console's own origin. A request changing something carries the
  // session's CSRF token; a 401 means the session ended, and the console goes back to sign-in.
  async function call<T>(method: string, path: string, body?: unknown): Promise<ApiOutcome<T>> {
    const unsafe = !SAFE_METHODS.includes(method);
    const csrfToken = session.value?.csrfToken;
    try {
      const data = await $fetch<T>(path, {
        baseURL: API_BASE_URL,
        method: method as 'GET',
        body: body as Record<string, unknown> | undefined,
        headers: unsafe && csrfToken ? { [CSRF_HEADER]: csrfToken } : {},
        retry: 0,
      });
      return { ok: true, data };
    } catch (error) {
      const failure = failureOf(error);
      if (failure.status === 401 && session.value && path !== ADMIN_API.session) {
        session.value = null;
        await navigateTo(CONSOLE_ROUTES.signIn);
      }
      return failure;
    }
  }

  async function signIn(email: string, password: string): Promise<ApiOutcome<ConsoleSession>> {
    const answer = await call<ConsoleSession>('POST', ADMIN_API.session, { email, password });
    if (answer.ok) {
      session.value = answer.data;
    }
    return answer;
  }

  async function completeSetup(input: {
    token: string;
    email: string;
    name: string;
    password: string;
  }): Promise<ApiOutcome<ConsoleSession>> {
    const answer = await call<ConsoleSession>('POST', ADMIN_API.setup, input);
    if (answer.ok) {
      session.value = answer.data;
    }
    return answer;
  }

  // The API ends the admin's other sessions; this one stays open.
  const changePassword = (currentPassword: string, newPassword: string) =>
    call<void>('PUT', ADMIN_API.password, { currentPassword, newPassword });

  async function signOut(): Promise<void> {
    await call('DELETE', ADMIN_API.session);
    session.value = null;
    await navigateTo(CONSOLE_ROUTES.signIn);
  }

  async function setupRequired(): Promise<boolean> {
    const answer = await call<{ required: boolean }>('GET', ADMIN_API.setup);
    return answer.ok && answer.data.required;
  }

  return { session, load, call, signIn, completeSetup, changePassword, signOut, setupRequired };
}

function failureOf(error: unknown): ApiOutcome<never> & { ok: false } {
  const { status, data } = error as {
    status?: number;
    data?: {
      code?: unknown;
      details?: {
        fields?: ({ path?: unknown } | string)[];
        reason?: unknown;
        permissions?: unknown;
        retryAfter?: unknown;
      };
    };
  };
  // A validation error names its fields as `{ path }`; PRICE_MISMATCH names them as strings.
  const fields = (data?.details?.fields ?? [])
    .map((field) => (typeof field === 'string' ? field : field.path))
    .filter((path): path is string => typeof path === 'string' && path !== '');
  return {
    ok: false,
    status: status ?? 0,
    code: typeof data?.code === 'string' ? data.code : undefined,
    fields,
    ...(typeof data?.details?.reason === 'string' ? { reason: data.details.reason } : {}),
    ...(typeof data?.details?.retryAfter === 'number' && data.details.retryAfter > 0
      ? { retryAfter: Math.ceil(data.details.retryAfter) }
      : {}),
    ...(Array.isArray(data?.details?.permissions)
      ? {
          permissions: data.details.permissions.filter(
            (permission): permission is string => typeof permission === 'string',
          ),
        }
      : {}),
  };
}
