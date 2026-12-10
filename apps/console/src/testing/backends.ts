import { APPLICATION_READS, INSTANCE_LEVEL_ROUTES } from './backends.constants';
import type {
  Backends,
  BackendsOptions,
  StubAnswer,
  StubApplication,
  StubCall,
  StubDeveloper,
  StubFailure,
  StubPrincipal,
} from './backends.types';

// The instance's admin API and a platform, in memory, behind `fetch`. The platform follows
// docs/CONSOLE_PLATFORM.md to the letter, its duties included: a call without credentials has no
// session, and a POST that is not JSON is refused.

function answer(status: number, body?: unknown, headers?: Record<string, string>): StubAnswer {
  return {
    status,
    ...(body === undefined ? {} : { body }),
    ...(headers === undefined ? {} : { headers }),
  };
}

function refusal(status: number, code: string): StubAnswer {
  return answer(status, { code, message: `stub: ${code}` });
}

function responseOf(stub: StubAnswer): Response {
  const empty = stub.body === undefined;
  return new Response(empty ? null : JSON.stringify(stub.body), {
    status: stub.status,
    headers: { ...(empty ? {} : { 'content-type': 'application/json' }), ...stub.headers },
  });
}

function accountOf(developer: StubDeveloper) {
  return {
    id: developer.id,
    email: developer.email,
    firstName: developer.firstName,
    pendingEmail: developer.pendingEmail,
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isSlug(slug: string): boolean {
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(slug) && !['new', 'sign-in'].includes(slug);
}

function platformAnswer(backends: Backends, call: StubCall, retryAfter: number): StubAnswer {
  const body = (call.body ?? {}) as Record<string, unknown>;
  const route = `${call.method} ${call.url.slice((backends.platformUrl ?? '').length)}`;
  if (call.method !== 'GET' && call.contentType !== 'application/json') {
    return refusal(403, 'forbidden');
  }
  // The session is a cookie: it travels only with credentials.
  const developer = call.credentials === 'include' ? backends.platformSession : null;
  const own = () => backends.applications.filter((one) => one.owner === developer?.id);
  const oauth = /^POST \/oauth\/([^/]+)\/start$/.exec(route);
  if (oauth) {
    const provider = oauth[1] ?? '';
    return backends.oauthProviders.includes(provider)
      ? answer(200, { url: `https://${provider}.example.test/authorize?state=stub` })
      : refusal(404, 'not_found');
  }
  const identity = /^POST \/account\/identities\/([^/]+)(\/unlink)?$/.exec(route);
  if (identity) {
    // pilo-cloud#21 checks a link's returnTo before the session.
    if (!identity[2] && !/^\/[^/\\?#]/.test(text(body['returnTo']))) return refusal(422, 'invalid');
    return developer
      ? identityAnswer(backends, developer, identity[1] ?? '', Boolean(identity[2]), body)
      : refusal(401, 'unauthenticated');
  }
  const deletion = /^POST \/applications\/([^/]+)\/deletion$/.exec(route);
  if (deletion) {
    return applicationDeletion(backends, developer, decodeURIComponent(deletion[1] ?? ''), body);
  }
  switch (route) {
    case 'POST /sign-up': {
      const email = text(body['email']);
      if (!email.includes('@') || text(body['password']).length < 8 || !text(body['firstName'])) {
        return refusal(422, 'invalid');
      }
      const known = backends.developers.find((one) => one.email === email);
      if (known?.verified) return refusal(409, 'email_taken');
      if (known) backends.developers.splice(backends.developers.indexOf(known), 1);
      backends.developers.push({
        id: `dev_${backends.developers.length + 1}`,
        email,
        password: text(body['password']),
        firstName: text(body['firstName']),
        verified: false,
        blocked: false,
        code: '123456',
        pendingEmail: null,
        identities: [],
      });
      return answer(202, { email, retryAfter });
    }
    case 'POST /sign-up/code': {
      const waiting = backends.developers.find(
        (one) => one.email === body['email'] && !one.verified,
      );
      if (waiting) waiting.code = '654321';
      return answer(202, { retryAfter });
    }
    case 'POST /sign-up/verify': {
      const waiting = backends.developers.find(
        (one) => one.email === body['email'] && !one.verified,
      );
      if (!waiting || waiting.code !== body['code']) return refusal(422, 'invalid_code');
      waiting.verified = true;
      backends.platformSession = waiting;
      return answer(200, { account: accountOf(waiting) });
    }
    case 'POST /sign-in': {
      const known = backends.developers.find(
        (one) => one.email === body['email'] && one.verified && one.password === body['password'],
      );
      if (!known) return refusal(401, 'invalid_credentials');
      if (known.blocked) return refusal(403, 'blocked');
      backends.platformSession = known;
      return answer(200, { account: accountOf(known) });
    }
    case 'GET /account/identities':
      return developer
        ? answer(200, { identities: developer.identities, hasPassword: developer.password !== '' })
        : refusal(401, 'unauthenticated');
    case 'GET /oauth/providers':
      return answer(200, { providers: backends.oauthProviders });
    // A forgotten password: the same answer whether an account has the address or not.
    case 'POST /password-reset': {
      const email = text(body['email']);
      if (!email.includes('@')) return refusal(422, 'invalid');
      const known = backends.developers.find((one) => one.email === email && one.verified);
      if (known) backends.resetLinks.set(`reset-${backends.resetLinks.size + 1}`, known.id);
      return answer(202, { email, retryAfter });
    }
    case 'POST /password-reset/inspect': {
      const known = resetDeveloper(backends, body['token']);
      return known
        ? answer(200, { email: known.email, expiresAt: '2026-12-10T12:00:00.000Z' })
        : refusal(422, 'invalid_token');
    }
    case 'POST /password-reset/complete': {
      const known = resetDeveloper(backends, body['token']);
      if (!known) return refusal(422, 'invalid_token');
      const newPassword = text(body['newPassword']);
      if (newPassword.length < 8) return refusal(422, 'invalid');
      known.password = newPassword;
      backends.resetLinks.delete(text(body['token']));
      backends.platformSession = known;
      return answer(200, { account: accountOf(known) });
    }
    case 'GET /session':
      return developer
        ? answer(200, { account: accountOf(developer) })
        : refusal(401, 'unauthenticated');
    case 'POST /sign-out':
      backends.platformSession = null;
      return answer(204);
    case 'GET /applications':
      return developer
        ? answer(200, {
            data: backends.applications
              .filter((one) => roleOf(one, developer.id))
              .map((one) => ({
                id: one.id,
                slug: one.slug,
                name: one.name,
                role: roleOf(one, developer.id),
              })),
          })
        : refusal(401, 'unauthenticated');
    case 'POST /applications': {
      if (!developer) return refusal(401, 'unauthenticated');
      const slug = text(body['slug']);
      const name = text(body['name']);
      if (!isSlug(slug) || !name) return refusal(422, 'invalid');
      if (backends.applications.some((one) => one.slug === slug)) {
        return refusal(409, 'slug_taken');
      }
      const created = { id: `app_${backends.applications.length + 1}`, slug, name };
      backends.applications.push({ ...created, owner: developer.id, admins: [] });
      return answer(201, created);
    }
    case 'POST /console-session': {
      if (!developer) return refusal(401, 'unauthenticated');
      if (own().length === 0) return refusal(409, 'no_application');
      const token = `one-time-${backends.tokens.size + 1}-${developer.id}`;
      backends.tokens.set(token, developer.id);
      return answer(201, { token });
    }
    default:
      return developer
        ? accountAnswer(backends, developer, route, body, retryAfter)
        : refusal(401, 'unauthenticated');
  }
}

// Linking or unlinking a provider (pilo#427): the password when the account has one.
function identityAnswer(
  backends: Backends,
  developer: StubDeveloper,
  provider: string,
  unlink: boolean,
  body: Record<string, unknown>,
): StubAnswer {
  if (developer.password) {
    if (typeof body['password'] !== 'string' || !body['password']) {
      return refusal(422, 'password_required');
    }
    if (body['password'] !== developer.password) return refusal(422, 'invalid_password');
  }
  const linked = developer.identities.find((one) => one.provider === provider);
  if (unlink) {
    if (!linked) return refusal(404, 'not_linked');
    if (!developer.password && developer.identities.length === 1) {
      return refusal(409, 'last_sign_in_method');
    }
    developer.identities.splice(developer.identities.indexOf(linked), 1);
    return answer(204);
  }
  if (!backends.oauthProviders.includes(provider)) return refusal(404, 'not_found');
  if (linked) return refusal(409, 'already_linked');
  const returnTo = text(body['returnTo']);
  if (!/^\/[^/\\?#]/.test(returnTo)) return refusal(422, 'invalid');
  return answer(200, { url: `https://${provider}.example.test/authorize?state=link` });
}

// The developer a reset link is for, while it is unused.
function resetDeveloper(backends: Backends, token: unknown): StubDeveloper | undefined {
  const id = typeof token === 'string' ? backends.resetLinks.get(token) : undefined;
  return backends.developers.find((one) => one.id === id);
}

// A developer's role in an application: none when they are not a member.
function roleOf(application: StubApplication, developer: string): 'owner' | 'admin' | undefined {
  if (application.owner === developer) return 'owner';
  return application.admins.includes(developer) ? 'admin' : undefined;
}

// Deleting an application (pilo-cloud#12): the checks in the platform's order, a stranger told
// nothing more than that it does not exist.
function applicationDeletion(
  backends: Backends,
  developer: StubDeveloper | null,
  slug: string,
  body: Record<string, unknown>,
): StubAnswer {
  if (!developer) return refusal(401, 'unauthenticated');
  const confirmation = body['confirmation'];
  if (typeof confirmation !== 'string') return refusal(422, 'invalid');
  const application = backends.applications.find((one) => one.slug === slug);
  const role = application && roleOf(application, developer.id);
  if (!application || !role) return refusal(404, 'not_found');
  if (role !== 'owner') return refusal(403, 'not_owner');
  if (confirmation.trim().toLowerCase() !== slug.toLowerCase()) return refusal(422, 'invalid');
  backends.applications.splice(backends.applications.indexOf(application), 1);
  return answer(204);
}

// Whether another account took the address the developer waits for: the change is then dropped.
function taken(backends: Backends, developer: StubDeveloper): boolean {
  const pending = developer.pendingEmail;
  if (!pending || !backends.developers.some((one) => one !== developer && one.email === pending)) {
    return false;
  }
  developer.pendingEmail = null;
  return true;
}

// The developer's own account (docs/CONSOLE_PLATFORM.md → The developer's account).
function accountAnswer(
  backends: Backends,
  developer: StubDeveloper,
  route: string,
  body: Record<string, unknown>,
  retryAfter: number,
): StubAnswer {
  switch (route) {
    case 'PATCH /account': {
      const firstName = text(body['firstName']).trim();
      if (!firstName) return refusal(422, 'invalid');
      developer.firstName = firstName;
      // The platform passes the name on to the instance.
      if (backends.instanceSession?.id === `adm_${developer.id}`) {
        backends.instanceSession.name = firstName;
      }
      return answer(200, { account: accountOf(developer) });
    }
    case 'POST /account/password':
      // An account that signs in with GitHub or Google only sets a password through a reset.
      if (!developer.password) return refusal(409, 'password_not_set');
      if (body['currentPassword'] !== developer.password) return refusal(422, 'invalid_password');
      if (text(body['newPassword']).length < 8) return refusal(422, 'invalid');
      developer.password = text(body['newPassword']);
      return answer(204);
    case 'POST /account/email': {
      const email = text(body['email']);
      if (!developer.password) return refusal(409, 'password_not_set');
      if (body['password'] !== developer.password) return refusal(422, 'invalid_password');
      if (!email.includes('@')) return refusal(422, 'invalid');
      if (backends.developers.some((one) => one.email === email)) {
        return refusal(409, 'email_taken');
      }
      developer.pendingEmail = email;
      developer.code = '246810';
      return answer(202, { email, retryAfter });
    }
    case 'POST /account/email/code':
      if (!developer.pendingEmail) return refusal(422, 'invalid');
      if (taken(backends, developer)) return refusal(409, 'email_taken');
      developer.code = '135790';
      return answer(202, { retryAfter });
    case 'POST /account/email/verify':
      if (!text(body['code'])) return refusal(422, 'invalid');
      if (taken(backends, developer)) return refusal(409, 'email_taken');
      if (!developer.pendingEmail || body['code'] !== developer.code) {
        return refusal(422, 'invalid_code');
      }
      developer.email = developer.pendingEmail;
      developer.pendingEmail = null;
      return answer(200, { account: accountOf(developer) });
    case 'DELETE /account/email':
      developer.pendingEmail = null;
      return answer(204);
    case 'POST /account/deletion': {
      // The platform's order: the confirmation, then sole ownership, then the password. Nothing
      // irreversible starts before every check passed.
      const confirmation = text(body['confirmation']).trim().toLowerCase();
      if (confirmation !== developer.email.toLowerCase()) return refusal(422, 'invalid');
      const owned = backends.applications.filter((one) => one.owner === developer.id);
      if (owned.length > 0) {
        return answer(409, {
          code: 'sole_owner',
          applications: owned.map(({ slug, name }) => ({ slug, name })),
        });
      }
      if (!developer.password) return refusal(409, 'password_not_set');
      if (body['password'] !== developer.password) return refusal(422, 'invalid_password');
      backends.developers.splice(backends.developers.indexOf(developer), 1);
      backends.platformSession = null;
      return answer(204);
    }
    default:
      return refusal(404, 'not_found');
  }
}

function sessionOf(principal: StubPrincipal) {
  return {
    admin: { id: principal.id, email: principal.email, name: principal.name },
    csrfToken: 'csrf-token',
    expiresAt: '2999-01-01T00:00:00.000Z',
  };
}

function instanceAnswer(backends: Backends, call: StubCall): StubAnswer {
  const body = (call.body ?? {}) as Record<string, unknown>;
  const principal = backends.instanceSession;
  const route = `${call.method} ${call.url.split('?')[0]}`;
  // An operated instance has none of them, whatever is presented.
  if (backends.platformUrl !== null && INSTANCE_LEVEL_ROUTES.some((one) => one.test(route))) {
    return refusal(404, 'NOT_ON_OPERATED_INSTANCE');
  }
  // The application's own reads need a session.
  const read = APPLICATION_READS[route];
  if (read !== undefined) return principal ? answer(200, read) : refusal(401, 'UNAUTHENTICATED');
  switch (route) {
    case 'GET /health/live':
    case 'GET /health/ready':
      return answer(200, { status: 'ok' });
    case 'GET /v1/admin/console':
      return answer(200, { platformUrl: backends.platformUrl });
    case 'GET /v1/admin/setup':
      return answer(200, { required: false });
    case 'GET /v1/admin/session':
      return principal ? answer(200, sessionOf(principal)) : refusal(401, 'UNAUTHENTICATED');
    case 'POST /v1/admin/session': {
      const admin = backends.admins.find(
        (one) => one.email === body['email'] && one.password === body['password'],
      );
      if (!admin) return refusal(401, 'ADMIN_CREDENTIALS_INVALID');
      backends.instanceSession = { ...admin, developer: false };
      return answer(200, sessionOf(backends.instanceSession));
    }
    case 'DELETE /v1/admin/session':
      backends.instanceSession = null;
      return answer(204);
    case 'POST /v1/admin/session/exchange': {
      const token = text(body['token']);
      const developer = backends.developers.find((one) => one.id === backends.tokens.get(token));
      // A token works once.
      backends.tokens.delete(token);
      if (!developer) return refusal(401, 'ADMIN_CREDENTIALS_INVALID');
      backends.instanceSession = {
        id: `adm_${developer.id}`,
        email: developer.email,
        name: developer.firstName,
        developer: true,
      };
      return answer(200, sessionOf(backends.instanceSession));
    }
    case 'GET /v1/admin/me': {
      if (!principal) return refusal(401, 'UNAUTHENTICATED');
      const developer = backends.developers.find((one) => `adm_${one.id}` === principal.id);
      const applications = backends.applications
        .filter((one) =>
          principal.developer ? developer && roleOf(one, developer.id) : !one.owner,
        )
        .map((one) => ({
          id: one.id,
          slug: one.slug,
          name: one.name,
          role: developer ? (roleOf(one, developer.id) ?? 'owner') : 'owner',
          default: !one.owner,
        }));
      return answer(200, {
        id: principal.id,
        email: principal.email,
        name: principal.name,
        applications,
      });
    }
    case 'GET /v1/admin/admins':
      return principal
        ? answer(200, {
            items: [
              {
                id: principal.id,
                email: principal.email,
                name: principal.name,
                role: 'owner',
                createdAt: '2026-12-01T09:00:00.000Z',
                lastSignedInAt: null,
              },
            ],
          })
        : refusal(401, 'UNAUTHENTICATED');
    default:
      // The pages under the shell read much more: a read that is not there leaves its block out.
      return refusal(404, 'NOT_FOUND');
  }
}

// The one-time token the console handed to the instance's exchange, if it did.
export function exchangedToken(backends: Backends): string | undefined {
  const body = backends.callsTo('POST /v1/admin/session/exchange')[0]?.body;
  const token =
    body !== null && typeof body === 'object' ? (body as { token?: unknown }).token : '';
  return typeof token === 'string' && token !== '' ? token : undefined;
}

export function createBackends(options: BackendsOptions = {}): Backends {
  const platformUrl =
    options.platformUrl === undefined ? 'https://platform.example.test/v1' : options.platformUrl;
  const failures = new Map<string, { failure: StubFailure; times: number }>();
  const developers = (options.developers ?? []).map((developer, index) =>
    Object.assign(
      {
        id: `dev_${index + 1}`,
        email: `dev${index + 1}@example.test`,
        password: 'correct horse battery',
        firstName: 'Ada',
        verified: true,
        blocked: false,
        code: '123456',
        pendingEmail: null,
        identities: [],
      } satisfies StubDeveloper,
      developer,
    ),
  );
  const applications: StubApplication[] = [
    { id: 'app_default', slug: 'default', name: 'Default', owner: undefined, admins: [] },
    ...(options.applications ?? []).map((application, index) =>
      Object.assign(
        {
          id: `app_${index + 1}`,
          slug: `app-${index + 1}`,
          name: `App ${index + 1}`,
          owner: developers[0]?.id,
          admins: [],
        } satisfies StubApplication,
        application,
      ),
    ),
  ];
  const admins = [
    {
      id: 'adm_owner',
      email: 'owner@example.test',
      name: 'Olive Owner',
      password: 'owner pass',
    },
  ];
  const signedInDeveloper = developers.find((one) => one.email === options.instanceSession);
  const signedInAdmin = admins.find((one) => one.email === options.instanceSession);
  const backends: Backends = {
    platformUrl,
    calls: [],
    developers,
    applications,
    admins,
    platformSession: developers.find((one) => one.email === options.platformSession) ?? null,
    instanceSession: signedInDeveloper
      ? {
          id: `adm_${signedInDeveloper.id}`,
          email: signedInDeveloper.email,
          name: signedInDeveloper.firstName,
          developer: true,
        }
      : signedInAdmin
        ? { ...signedInAdmin, developer: false }
        : null,
    tokens: new Map(),
    resetLinks: new Map(),
    oauthProviders: [],
    fail(route, failure, times = Infinity) {
      failures.set(route, { failure, times });
    },
    callsTo(route) {
      return backends.calls.filter((call) => routeOf(call) === route);
    },
    fetch: async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const call: StubCall = {
        method: init?.method ?? 'GET',
        url,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        credentials: init?.credentials,
        contentType: headers.get('content-type'),
      };
      backends.calls.push(call);
      const planned = failures.get(routeOf(call));
      if (planned && planned.times > 0) {
        planned.times -= 1;
        if (planned.failure === 'network') throw new TypeError('Failed to fetch');
        return responseOf(planned.failure);
      }
      const onPlatform = platformUrl !== null && url.startsWith(platformUrl);
      if (!onPlatform && !url.startsWith('/')) throw new TypeError('Failed to fetch');
      return responseOf(
        onPlatform
          ? platformAnswer(backends, call, options.retryAfter ?? 30)
          : instanceAnswer(backends, call),
      );
    },
  };

  // A call's route as tests name it: the platform's without its base.
  function routeOf(call: StubCall): string {
    const path =
      platformUrl !== null && call.url.startsWith(platformUrl)
        ? call.url.slice(platformUrl.length)
        : call.url.split('?')[0];
    return `${call.method} ${path}`;
  }

  return backends;
}
